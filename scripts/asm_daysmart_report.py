"""
ASM ↔ DaySmart Daily Sync Report
----------------------------------
Compares current ASM shelter animals against DaySmart patients and emails a
daily status report to the configured recipient(s).

The report shows:
  - How many ASM animals are now synced into DaySmart (have an ASM code tagged)
  - Animals added to DaySmart since the previous day (determined by comparing
    the current synced set to a local cache written after each run)
  - Animals still in ASM with no DaySmart record (pending next creation sync)
  - Animals skipped due to name-only match (exist in DaySmart but not yet tagged)

Email is sent via the Resend API (https://resend.com).
Requires FOURPAWS_RESEND_API_KEY in .env.asm_daysmart.

Run:
  export $(grep -v '^#' .env.asm_daysmart | xargs) && python3 scripts/asm_daysmart_report.py
"""

from __future__ import annotations

import json
import logging
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import requests

# ---------------------------------------------------------------------------
# Credentials
# ---------------------------------------------------------------------------

ASM_BASE_URL = os.environ.get("ASM_BASE_URL", "https://service.sheltermanager.com")
ASM_ACCOUNT  = os.environ["ASM_ACCOUNT"]
ASM_USERNAME = os.environ["ASM_USERNAME"]
ASM_PASSWORD = os.environ["ASM_PASSWORD"]

DS_CLIENT_ID     = os.environ["DS_CLIENT_ID"]
DS_CLIENT_SECRET = os.environ["DS_CLIENT_SECRET"]
DS_API_KEY       = os.environ["DS_API_KEY"]
DS_DOMAIN        = os.environ["DS_DOMAIN"]

RESEND_API_KEY = os.environ.get("FOURPAWS_RESEND_API_KEY", os.environ.get("RESEND_API_KEY", ""))
FROM_EMAIL     = os.environ.get("FROM_EMAIL", "noreply@everypetmatters.org")
REPORT_TO      = os.environ.get("REPORT_TO", "angie.romero@4pawsrescue.org")

# Cache file to detect what's new since yesterday
CACHE_FILE = Path(__file__).parent / "output" / ".sync_report_cache.json"

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

ASM_CODE_PATTERN = re.compile(r"\s*-\s*([A-Z]\d{4,})\s*$")
ASM_CODE_VALID   = re.compile(r"^[A-Z]\d{7}$")


def normalise(s: str) -> str:
    return (s or "").strip().lower().replace(" & ", " and ")


def extract_asm_code(name: str) -> str | None:
    m = ASM_CODE_PATTERN.search(name)
    return m.group(1) if m else None


# ---------------------------------------------------------------------------
# ASM API
# ---------------------------------------------------------------------------

def asm_get_shelter_animals() -> list[dict]:
    resp = requests.get(
        f"{ASM_BASE_URL}/service",
        params={
            "method": "json_shelter_animals",
            "account": ASM_ACCOUNT,
            "username": ASM_USERNAME,
            "password": ASM_PASSWORD,
        },
        timeout=30,
    )
    resp.raise_for_status()
    animals = resp.json()
    log.info("ASM: %d shelter animals fetched.", len(animals))
    return animals


# ---------------------------------------------------------------------------
# DaySmart API
# ---------------------------------------------------------------------------

def ds_get_token() -> str:
    resp = requests.post(
        f"{DS_DOMAIN}/oauth/access_token",
        data={
            "grant_type": "client_credentials",
            "client_id": DS_CLIENT_ID,
            "client_secret": DS_CLIENT_SECRET,
            "scope": "APIService",
        },
        headers={
            "x-api-key": DS_CLIENT_SECRET,
            "Content-Type": "application/x-www-form-urlencoded",
        },
        timeout=15,
    )
    resp.raise_for_status()
    log.info("DaySmart token obtained.")
    return resp.json()["access_token"]


def ds_scan_patients(token: str) -> tuple[set[str], set[str]]:
    """
    Page through /clients and return:
      asm_codes_in_ds  — ASM codes already tagged in DaySmart patient names
      ds_base_names    — normalised patient base names (code suffix stripped)
    """
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/clients"
    headers = {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
    }
    asm_codes_in_ds: set[str] = set()
    ds_base_names: set[str]   = set()
    page = 1
    total = 0
    while True:
        resp = requests.get(url, headers=headers, params={"page": page, "perPage": 200}, timeout=30)
        resp.raise_for_status()
        body = resp.json()["response"]
        for client in body.get("resources", []):
            for p in client.get("patients", []):
                total += 1
                pname = p.get("name", "")
                base  = ASM_CODE_PATTERN.sub("", pname).strip()
                ds_base_names.add(normalise(base))
                code = extract_asm_code(pname)
                if code:
                    asm_codes_in_ds.add(code)
        meta = body.get("meta", {})
        if page >= meta.get("lastPage", 1):
            break
        page += 1
    log.info("DaySmart: %d patients scanned, %d with ASM codes.", total, len(asm_codes_in_ds))
    return asm_codes_in_ds, ds_base_names


# ---------------------------------------------------------------------------
# Cache (detect new since yesterday)
# ---------------------------------------------------------------------------

def load_cache() -> set[str]:
    """Load the set of ASM codes that were synced as of the last report run."""
    if CACHE_FILE.exists():
        try:
            data = json.loads(CACHE_FILE.read_text())
            return set(data.get("synced_codes", []))
        except Exception:
            pass
    return set()


def save_cache(synced_codes: set[str]) -> None:
    CACHE_FILE.parent.mkdir(exist_ok=True)
    CACHE_FILE.write_text(json.dumps({
        "synced_codes": sorted(synced_codes),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }, indent=2))


# ---------------------------------------------------------------------------
# Email via Resend
# ---------------------------------------------------------------------------

def send_email(subject: str, text_body: str, html_body: str) -> bool:
    if not RESEND_API_KEY:
        log.error(
            "FOURPAWS_RESEND_API_KEY is not set. Add it to .env.asm_daysmart to enable email reports."
        )
        return False
    resp = requests.post(
        "https://api.resend.com/emails",
        headers={
            "Authorization": f"Bearer {RESEND_API_KEY}",
            "Content-Type": "application/json",
        },
        json={
            "from": FROM_EMAIL,
            "to": [REPORT_TO],
            "subject": subject,
            "text": text_body,
            "html": html_body,
        },
        timeout=15,
    )
    if resp.status_code in (200, 201):
        log.info("Report email sent to %s (id=%s)", REPORT_TO, resp.json().get("id"))
        return True
    log.error("Failed to send email: %s — %s", resp.status_code, resp.text[:300])
    return False


# ---------------------------------------------------------------------------
# Build report
# ---------------------------------------------------------------------------

def build_report(
    asm_animals: list[dict],
    asm_codes_in_ds: set[str],
    ds_base_names: set[str],
    previous_synced: set[str],
    run_date: str,
) -> tuple[str, str, str]:
    """
    Returns (subject, text_body, html_body).
    """
    synced       = []   # in ASM and in DaySmart (code tagged)
    name_only    = []   # in ASM and in DaySmart by name but not yet tagged
    pending      = []   # in ASM, not in DaySmart at all
    newly_synced = []   # synced today (not in yesterday's cache)

    for animal in asm_animals:
        name = (animal.get("ANIMALNAME") or "").strip()
        code = (animal.get("SHELTERCODE") or "").strip()
        if not code or not ASM_CODE_VALID.match(code):
            continue

        if code in asm_codes_in_ds:
            synced.append((name, code))
            if code not in previous_synced:
                newly_synced.append((name, code))
        elif normalise(name) in ds_base_names:
            name_only.append((name, code))
        else:
            pending.append((name, code))

    subject = f"ASM → DaySmart Sync Report — {run_date}"

    # ---- plain text ----
    lines = [
        f"ASM → DaySmart Sync Report",
        f"Generated: {run_date}",
        "",
        f"SUMMARY",
        f"  Synced (in both systems):        {len(synced)}",
        f"  Added to DaySmart today:         {len(newly_synced)}",
        f"  In DaySmart by name (not tagged):{len(name_only)}",
        f"  Pending (ASM only):              {len(pending)}",
        "",
    ]
    if newly_synced:
        lines += ["ADDED TO DAYSMART TODAY:"]
        for name, code in sorted(newly_synced):
            lines.append(f"  {name} ({code})")
        lines.append("")
    if pending:
        lines += ["PENDING — IN ASM, NOT YET IN DAYSMART:"]
        for name, code in sorted(pending):
            lines.append(f"  {name} ({code})")
        lines.append("")
    if name_only:
        lines += ["IN DAYSMART BY NAME BUT NOT YET TAGGED WITH ASM ID:"]
        for name, code in sorted(name_only):
            lines.append(f"  {name} ({code})")
        lines.append("")
    text_body = "\n".join(lines)

    # ---- HTML ----
    def table_rows(items: list[tuple[str, str]]) -> str:
        return "\n".join(
            f"<tr><td style='padding:4px 12px 4px 0'>{n}</td>"
            f"<td style='padding:4px 0;color:#666;font-family:monospace'>{c}</td></tr>"
            for n, c in sorted(items)
        )

    newly_section = ""
    if newly_synced:
        newly_section = f"""
        <h3 style='color:#2a7a2a'>✓ Added to DaySmart Today ({len(newly_synced)})</h3>
        <table style='border-collapse:collapse'>{table_rows(newly_synced)}</table>
        """

    pending_section = ""
    if pending:
        pending_section = f"""
        <h3 style='color:#b85c00'>⏳ Pending — In ASM, Not Yet in DaySmart ({len(pending)})</h3>
        <table style='border-collapse:collapse'>{table_rows(pending)}</table>
        """

    name_only_section = ""
    if name_only:
        name_only_section = f"""
        <h3 style='color:#555'>⚠ In DaySmart by Name But Not Tagged ({len(name_only)})</h3>
        <p style='color:#555;font-size:13px'>These animals exist in DaySmart under the same name but the ASM shelter code
        hasn't been appended yet. The creation sync will skip them to avoid duplicates.</p>
        <table style='border-collapse:collapse'>{table_rows(name_only)}</table>
        """

    html_body = f"""
    <div style='font-family:Arial,sans-serif;max-width:680px;margin:0 auto'>
      <h2 style='color:#333'>ASM → DaySmart Sync Report</h2>
      <p style='color:#666'>Generated: {run_date}</p>

      <table style='border-collapse:collapse;margin-bottom:24px'>
        <tr style='background:#f5f5f5'>
          <td style='padding:8px 24px 8px 12px;font-weight:bold'>Synced (in both systems)</td>
          <td style='padding:8px 12px;font-size:18px;font-weight:bold;color:#2a7a2a'>{len(synced)}</td>
        </tr>
        <tr>
          <td style='padding:8px 24px 8px 12px;font-weight:bold'>Added to DaySmart today</td>
          <td style='padding:8px 12px;font-size:18px;font-weight:bold;color:#2a7a2a'>{len(newly_synced)}</td>
        </tr>
        <tr style='background:#f5f5f5'>
          <td style='padding:8px 24px 8px 12px'>In DaySmart by name (not tagged)</td>
          <td style='padding:8px 12px;font-size:18px;color:#555'>{len(name_only)}</td>
        </tr>
        <tr>
          <td style='padding:8px 24px 8px 12px'>Pending (ASM only, not yet in DaySmart)</td>
          <td style='padding:8px 12px;font-size:18px;color:#b85c00'>{len(pending)}</td>
        </tr>
      </table>

      {newly_section}
      {pending_section}
      {name_only_section}

      <p style='color:#aaa;font-size:12px;margin-top:32px'>
        Automated report from Every Pet Matters · ASM → DaySmart sync
      </p>
    </div>
    """

    return subject, text_body, html_body


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    run_date = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    log.info("=== ASM ↔ DaySmart daily sync report — %s ===", run_date)

    # 1. Authenticate DaySmart
    token = ds_get_token()

    # 2. Fetch both systems in parallel-ish
    log.info("Fetching ASM shelter animals …")
    asm_animals = asm_get_shelter_animals()

    log.info("Scanning DaySmart patients …")
    asm_codes_in_ds, ds_base_names = ds_scan_patients(token)

    # 3. Load yesterday's cache
    previous_synced = load_cache()
    log.info("Previously synced codes (from cache): %d", len(previous_synced))

    # 4. Build report
    subject, text_body, html_body = build_report(
        asm_animals, asm_codes_in_ds, ds_base_names, previous_synced, run_date
    )
    log.info("Report built. Sending email to %s …", REPORT_TO)

    # 5. Send email
    send_email(subject, text_body, html_body)

    # 6. Save cache for next run
    save_cache(asm_codes_in_ds)
    log.info("Cache updated.")

    # Print text report to stdout as well
    log.info("\n%s", text_body)
    log.info("=== Report complete ===")


if __name__ == "__main__":
    main()

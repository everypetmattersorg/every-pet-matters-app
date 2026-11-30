"""
DaySmart Name Reconciliation Script
-------------------------------------
Finds ASM animals that have no matching DaySmart patient, then looks for
DaySmart patients with the EXACT same name and NO existing ASM code.

Rules:
  - A DaySmart patient that already has ANY code in its name is a different
    animal — we NEVER override an existing ID, even if it looks wrong.
  - The only valid action is ADDING a code to a patient whose name matches
    exactly but has no code at all.
  - One no-code match → confirmed (safe to add the code).
  - Multiple no-code matches with the same name → ambiguous (needs manual review).
  - Any DaySmart patient with an existing code → left alone, regardless of name.

Usage:
  python3 scripts/ds_reconcile_names.py            # dry-run: HTML report only
  python3 scripts/ds_reconcile_names.py --apply    # PATCH confirmed matches in DaySmart
"""

from __future__ import annotations

import argparse
import logging
import os
import re
import sys
import time
from datetime import datetime, timezone

import requests

# ---------------------------------------------------------------------------
# Credentials
# ---------------------------------------------------------------------------

ASM_BASE_URL = os.environ.get("ASM_BASE_URL", "https://us01d.sheltermanager.com")
ASM_ACCOUNT  = os.environ["ASM_ACCOUNT"]
ASM_USERNAME = os.environ["ASM_USERNAME"]
ASM_PASSWORD = os.environ["ASM_PASSWORD"]

DS_CLIENT_ID     = os.environ["DS_CLIENT_ID"]
DS_CLIENT_SECRET = os.environ["DS_CLIENT_SECRET"]
DS_API_KEY       = os.environ["DS_API_KEY"]
DS_DOMAIN        = os.environ["DS_DOMAIN"]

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
# Patterns
# ---------------------------------------------------------------------------

ASM_CODE_PATTERN  = re.compile(r"\s*-\s*([A-Z]\d{4,})\s*$")
ASM_CODE_ANYWHERE = re.compile(r'\b([A-Z]\d{4,})\b')
ASM_CODE_VALID    = re.compile(r"^[A-Z]\d{7}$")

REPORT_PATH = "scripts/output/ds_reconcile_report.html"


def normalise(s: str) -> str:
    return (s or "").strip().lower()


def strip_code(name: str) -> str:
    """Remove any ASM code from a DaySmart patient name and return the base name."""
    name = ASM_CODE_PATTERN.sub("", name)
    name = ASM_CODE_ANYWHERE.sub("", name)
    return name.strip(" -")


# ---------------------------------------------------------------------------
# ASM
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
# DaySmart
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


def ds_all_patients(token: str) -> list[dict]:
    headers = {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
    }
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/patients"
    patients = []
    page = 1
    while True:
        resp = requests.get(url, headers=headers, params={"page": page, "perPage": 200}, timeout=30)
        resp.raise_for_status()
        body = resp.json()["response"]
        patients.extend(body.get("resources", []))
        if page >= body.get("meta", {}).get("lastPage", 1):
            break
        page += 1
    log.info("DaySmart: %d total patients fetched.", len(patients))
    return patients


def ds_patch_patient(token: str, patient_id: str, new_name: str) -> bool:
    headers = {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/patients/{patient_id}"
    resp = requests.patch(url, headers=headers, json={"name": new_name}, timeout=15)
    if resp.status_code in (200, 204):
        return True
    log.warning("  PATCH failed (%d): %s", resp.status_code, resp.text[:200])
    return False


# ---------------------------------------------------------------------------
# Matching logic
# ---------------------------------------------------------------------------

def build_ds_index(patients: list[dict]) -> dict[str, list[dict]]:
    """
    Build an index: normalised base name → list of DaySmart patients with that base name.
    Strips ASM codes (and "4 Paws" suffix from the display name) before indexing.
    """
    index: dict[str, list[dict]] = {}
    for p in patients:
        raw = p.get("name", "")
        base = strip_code(raw).rstrip()
        key = normalise(base)
        if key:
            index.setdefault(key, []).append(p)
    return index


def find_matches(asm_animals: list[dict], ds_patients: list[dict]) -> tuple[list, list, list]:
    """
    Returns three lists:
      confirmed  — one clear DaySmart match found; safe to rename
      ambiguous  — multiple DaySmart patients with same base name; needs human review
      unmatched  — no DaySmart patient found by name at all
    """
    # Build set of ASM codes already in DaySmart (to identify already-matched animals)
    asm_codes_in_ds: set[str] = set()
    ds_full_names: set[str] = set()
    ds_base_names: set[str] = set()
    for p in ds_patients:
        pname = p.get("name", "")
        ds_full_names.add(normalise(pname))
        base = ASM_CODE_PATTERN.sub("", pname).strip()
        ds_base_names.add(normalise(base))
        for m in ASM_CODE_ANYWHERE.finditer(pname):
            asm_codes_in_ds.add(m.group(1))

    ds_index = build_ds_index(ds_patients)

    confirmed = []
    ambiguous = []
    unmatched = []

    for animal in asm_animals:
        name = (animal.get("ANIMALNAME") or "").strip()
        code = (animal.get("SHELTERCODE") or "").strip()

        if not code or not ASM_CODE_VALID.match(code):
            continue

        ds_name = f"{name} - {code}"

        # Skip animals already matched
        if (normalise(ds_name) in ds_full_names
                or normalise(name) in ds_base_names
                or code in asm_codes_in_ds):
            continue

        # Look for DaySmart patients whose base name matches this ASM animal name
        candidates = ds_index.get(normalise(name), [])

        # Only consider candidates with NO existing ASM code in the name at all.
        # If a DaySmart patient already has any code (even a wrong one), it is a
        # different animal — we never override an existing ID.
        clean_candidates = [
            c for c in candidates
            if not ASM_CODE_ANYWHERE.search(c.get("name", ""))
        ]

        proposed_name = f"{name} - {code}"

        if len(clean_candidates) == 1:
            c = clean_candidates[0]
            confirmed.append({
                "asm_name":      name,
                "asm_code":      code,
                "ds_id":         c["id"],
                "ds_current":    c.get("name", ""),
                "ds_proposed":   proposed_name,
                "ds_status":     c.get("status", ""),
                "location":      (animal.get("SHELTERLOCATIONNAME") or
                                  animal.get("ACTIVEMOVEMENTTYPENAME") or ""),
            })
        elif len(clean_candidates) > 1:
            ambiguous.append({
                "asm_name":    name,
                "asm_code":    code,
                "ds_proposed": proposed_name,
                "candidates":  [{"id": c["id"], "name": c.get("name", ""),
                                  "status": c.get("status", "")} for c in clean_candidates],
            })
        else:
            unmatched.append({
                "asm_name": name,
                "asm_code": code,
                "location": (animal.get("SHELTERLOCATIONNAME") or
                              animal.get("ACTIVEMOVEMENTTYPENAME") or ""),
            })

    return confirmed, ambiguous, unmatched


# ---------------------------------------------------------------------------
# HTML report
# ---------------------------------------------------------------------------

def write_html_report(confirmed: list, ambiguous: list, unmatched: list) -> None:
    os.makedirs(os.path.dirname(REPORT_PATH), exist_ok=True)
    now = datetime.now(timezone.utc).strftime("%B %d, %Y at %I:%M %p UTC")

    def row_color(i):
        return "#f9f9f9" if i % 2 else "#ffffff"

    confirmed_rows = "".join(
        f"<tr style='background:{row_color(i)}'>"
        f"<td style='padding:6px 12px'>{r['asm_name']}</td>"
        f"<td style='padding:6px 12px;font-family:monospace'>{r['asm_code']}</td>"
        f"<td style='padding:6px 12px;color:#888'>{r['ds_current']}</td>"
        f"<td style='padding:6px 12px;color:#2d6a4f;font-weight:bold'>{r['ds_proposed']}</td>"
        f"<td style='padding:6px 12px'>{r['ds_status']}</td>"
        f"<td style='padding:6px 12px'>{r['location']}</td></tr>"
        for i, r in enumerate(confirmed)
    )

    ambiguous_rows = "".join(
        f"<tr style='background:#fff3cd'>"
        f"<td style='padding:6px 12px'>{r['asm_name']}</td>"
        f"<td style='padding:6px 12px;font-family:monospace'>{r['asm_code']}</td>"
        f"<td style='padding:6px 12px'>"
        + "<br>".join(f"{c['name']} ({c['status']})" for c in r['candidates']) +
        f"</td></tr>"
        for r in ambiguous
    )

    unmatched_rows = "".join(
        f"<tr style='background:{row_color(i)}'>"
        f"<td style='padding:6px 12px'>{r['asm_name']}</td>"
        f"<td style='padding:6px 12px;font-family:monospace'>{r['asm_code']}</td>"
        f"<td style='padding:6px 12px'>{r['location']}</td></tr>"
        for i, r in enumerate(unmatched)
    )

    html = f"""<!DOCTYPE html>
<html><head><meta charset='utf-8'>
<title>DaySmart Reconciliation Report — {now}</title>
<style>
  body {{ font-family: sans-serif; max-width: 1000px; margin: 30px auto; color: #333; }}
  h1 {{ color: #2d6a4f; }}
  h2 {{ color: #2d6a4f; border-bottom: 2px solid #2d6a4f; padding-bottom: 6px; margin-top: 40px; }}
  table {{ border-collapse: collapse; width: 100%; margin-bottom: 30px; }}
  th {{ background: #2d6a4f; color: #fff; padding: 8px 12px; text-align: left; }}
  td {{ border-bottom: 1px solid #eee; }}
  .badge {{ display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 12px; font-weight: bold; }}
  .ok {{ background: #d4edda; color: #155724; }}
  .warn {{ background: #fff3cd; color: #856404; }}
  .err {{ background: #f8d7da; color: #721c24; }}
  .cmd {{ background: #f4f4f4; padding: 10px 16px; border-radius: 4px; font-family: monospace; font-size: 14px; }}
</style>
</head><body>
<h1>DaySmart Name Reconciliation Report</h1>
<p>Generated: {now}</p>
<p>
  <span class='badge ok'>{len(confirmed)} confirmed matches</span>&nbsp;
  <span class='badge warn'>{len(ambiguous)} ambiguous</span>&nbsp;
  <span class='badge err'>{len(unmatched)} no match found</span>
</p>

<h2>✓ Confirmed Matches — safe to rename</h2>
<p>These DaySmart patients matched an ASM animal by name. Run with <code>--apply</code> to rename them.</p>
<p class='cmd'>cd /Users/erinmaxson/Downloads/every-pet-matters-main &amp;&amp; set -a &amp;&amp; source .env.asm_daysmart &amp;&amp; set +a &amp;&amp; python3 scripts/ds_reconcile_names.py --apply</p>
{'<table><thead><tr><th>ASM Name</th><th>ASM Code</th><th>Current DaySmart Name</th><th>Proposed New Name</th><th>DS Status</th><th>Location</th></tr></thead><tbody>' + confirmed_rows + '</tbody></table>' if confirmed else '<p style="color:#888">No confirmed matches.</p>'}

<h2>⚠ Ambiguous — multiple DaySmart patients with same name</h2>
<p>These need manual review in DaySmart before patching.</p>
{'<table><thead><tr><th>ASM Name</th><th>ASM Code</th><th>DaySmart Candidates</th></tr></thead><tbody>' + ambiguous_rows + '</tbody></table>' if ambiguous else '<p style="color:#888">None.</p>'}

<h2>✗ No Match Found — not yet in DaySmart</h2>
<p>These animals will be created fresh by the nightly import (9:15 PM).</p>
{'<table><thead><tr><th>ASM Name</th><th>ASM Code</th><th>Location</th></tr></thead><tbody>' + unmatched_rows + '</tbody></table>' if unmatched else '<p style="color:#888">None.</p>'}

</body></html>"""

    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        f.write(html)
    log.info("HTML report written to: %s", REPORT_PATH)


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true",
                        help="PATCH confirmed matches in DaySmart (default is dry-run)")
    args = parser.parse_args()

    if args.apply:
        log.info("=== LIVE RUN — will PATCH confirmed matches in DaySmart ===")
    else:
        log.info("=== DRY RUN — report only, no changes ===")

    token = ds_get_token()

    log.info("Fetching all DaySmart patients …")
    ds_patients = ds_all_patients(token)

    log.info("Fetching ASM shelter animals …")
    asm_animals = asm_get_shelter_animals()

    log.info("Matching …")
    confirmed, ambiguous, unmatched = find_matches(asm_animals, ds_patients)

    log.info("Results: %d confirmed  |  %d ambiguous  |  %d no match",
             len(confirmed), len(ambiguous), len(unmatched))

    write_html_report(confirmed, ambiguous, unmatched)

    if not args.apply:
        log.info("Dry-run complete. Review the HTML report, then run with --apply to patch.")
        if confirmed:
            log.info("Confirmed matches that would be renamed:")
            for r in confirmed:
                log.info("  %-40s  →  %s", r["ds_current"], r["ds_proposed"])
        return

    # Apply patches
    if not confirmed:
        log.info("No confirmed matches to patch.")
        return

    log.info("Patching %d confirmed matches …", len(confirmed))
    success = 0
    failed  = 0
    for r in confirmed:
        log.info("  Renaming: '%s'  →  '%s'", r["ds_current"], r["ds_proposed"])
        ok = ds_patch_patient(token, r["ds_id"], r["ds_proposed"])
        if ok:
            success += 1
        else:
            failed += 1
        time.sleep(0.3)

    log.info("=== Done. Patched: %d  Failed: %d ===", success, failed)
    if failed:
        log.warning("Some patches failed — re-run to retry.")
        sys.exit(1)


if __name__ == "__main__":
    main()

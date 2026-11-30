"""
ASM DS Phantom Record Cleanup Script
--------------------------------------
Detects and deletes ASM animals whose shelter code starts with "DS" — phantom
records created by ASM's native DaySmart Vetter integration, which duplicates
animals we already manage via our own DaySmart sync scripts.

If any are found, deletes them and emails an alert report via Resend.

SETUP: Credentials are read from environment variables (see .env.asm_daysmart).
Run manually: python3 scripts/ds_phantom_cleanup.py
Scheduled:    Every 4 hours via Cowork (ds-phantom-cleanup task).
"""

import logging
import os
import sys
import time
from datetime import datetime, timezone

import requests

# ---------------------------------------------------------------------------
# Credentials — loaded from environment (see .env.asm_daysmart)
# ---------------------------------------------------------------------------

ASM_BASE_URL = os.environ.get("ASM_BASE_URL", "https://us01d.sheltermanager.com")
ASM_ACCOUNT  = os.environ["ASM_ACCOUNT"]
ASM_USERNAME = os.environ["ASM_USERNAME"]
ASM_PASSWORD = os.environ["ASM_PASSWORD"]

RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "")
FROM_EMAIL = os.environ.get("FROM_EMAIL", "noreply@everypetmatters.org")
ALERT_TO = [
    addr.strip() for addr in os.environ.get("DS_PHANTOM_ALERT_TO", "erin@everypetmatters.org").split(",") if addr.strip()
]

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger(__name__)


def send_alert_email(ds_animals, records_detail, run_time, deleted, failed):
    rows = "".join(f"""
    <tr>
      <td style='padding:6px 12px;border-bottom:1px solid #eee;font-family:monospace'>{r['shelter_code']}</td>
      <td style='padding:6px 12px;border-bottom:1px solid #eee'>{r['name']}</td>
      <td style='padding:6px 12px;border-bottom:1px solid #eee'>{r['created']}</td>
      <td style='padding:6px 12px;border-bottom:1px solid #eee'>{r['created_by']}</td>
      <td style='padding:6px 12px;border-bottom:1px solid #eee;font-size:11px;color:#666'>{r['comments']}</td>
    </tr>""" for r in records_detail)

    html = f"""
    <div style='font-family:sans-serif;max-width:800px;margin:0 auto'>
      <h2 style='color:#c0392b'>⚠️ DS Phantom Records Detected &amp; Deleted in ASM</h2>
      <p>Run time: <strong>{run_time}</strong></p>
      <p><strong>{len(ds_animals)} DS phantom record(s)</strong> were found in Animal Shelter Manager and automatically deleted.</p>
      <p style='color:#666'>These records are created by ASM's native DaySmart Vetter integration, which is still active despite our attempts to disable it. Please contact ASM support (account {ASM_ACCOUNT} on {ASM_BASE_URL.split('//')[-1]}) to fully disable this integration.</p>
      <table style='width:100%;border-collapse:collapse;margin-top:16px'>
        <thead>
          <tr style='background:#f5f5f5'>
            <th style='padding:8px 12px;text-align:left'>Shelter Code</th>
            <th style='padding:8px 12px;text-align:left'>Name</th>
            <th style='padding:8px 12px;text-align:left'>Created</th>
            <th style='padding:8px 12px;text-align:left'>Created By</th>
            <th style='padding:8px 12px;text-align:left'>Comments</th>
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
      <p style='margin-top:24px;color:#888;font-size:12px'>This report is sent automatically by the DS Phantom Cleanup task running every 4 hours.</p>
    </div>"""

    resp = requests.post("https://api.resend.com/emails", headers={
        "Authorization": f"Bearer {RESEND_API_KEY}",
        "Content-Type": "application/json",
    }, json={
        "from": FROM_EMAIL,
        "to": ALERT_TO,
        "subject": f"[ASM Alert] {len(ds_animals)} DS Phantom Record(s) Detected & Deleted — {run_time}",
        "html": html,
    }, timeout=15)

    if resp.status_code in (200, 201):
        log.info("Alert email sent to %s", ", ".join(ALERT_TO))
    else:
        log.warning("Email failed: %s %s", resp.status_code, resp.text[:200])


def main():
    run_time = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    resp = requests.get(f"{ASM_BASE_URL}/service", params={
        "method": "json_shelter_animals",
        "account": ASM_ACCOUNT,
        "username": ASM_USERNAME,
        "password": ASM_PASSWORD,
    }, timeout=30)
    resp.raise_for_status()
    animals = resp.json()
    ds_animals = [a for a in animals if a.get("SHELTERCODE", "").upper().startswith("DS")]

    log.info("Total animals: %d | DS phantom records: %d", len(animals), len(ds_animals))

    if not ds_animals:
        log.info("ASM is clean — no DS records found.")
        return

    records_detail = []
    for a in ds_animals:
        detail = {
            "shelter_code": a.get("SHELTERCODE", ""),
            "name": a.get("ANIMALNAME", ""),
            "created": str(a.get("CREATEDDATE", ""))[:19],
            "last_changed": str(a.get("LASTCHANGEDDATE", ""))[:19],
            "created_by": a.get("CREATEDBY", "(blank)"),
            "comments": a.get("ANIMALCOMMENTS", "")[:120],
        }
        records_detail.append(detail)
        log.info("FOUND: %s | %s | created %s | by: %s",
                  detail['shelter_code'], detail['name'], detail['created'], detail['created_by'])

    session = requests.Session()
    session.post(f"{ASM_BASE_URL}/login", data={
        "username": ASM_USERNAME, "password": ASM_PASSWORD, "database": ASM_ACCOUNT
    }, headers={"Content-Type": "application/x-www-form-urlencoded"}, timeout=15)

    deleted, failed = 0, []
    for a in ds_animals:
        r = session.post(f"{ASM_BASE_URL}/animal",
            data={"mode": "delete", "animalid": a["ID"]},
            headers={"Content-Type": "application/x-www-form-urlencoded"}, timeout=15)
        if r.status_code == 200 and r.text.strip() in ("", "None", "null"):
            deleted += 1
        else:
            failed.append(a.get("SHELTERCODE"))
        time.sleep(0.05)

    log.info("Deleted: %d | Failed: %d", deleted, len(failed))

    if RESEND_API_KEY:
        send_alert_email(ds_animals, records_detail, run_time, deleted, failed)
    else:
        log.info("RESEND_API_KEY not set — skipping email alert")


if __name__ == "__main__":
    main()

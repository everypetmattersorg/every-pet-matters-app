"""
DaySmart Duplicate Vaccination Finder
--------------------------------------
Pulls every vaccination record (given reminders) from DaySmart and flags
patients who have more than one entry for the same vaccine type, so they
can be reviewed and cleaned up manually in DaySmart.

This is READ-ONLY — it does not modify DaySmart or ASM. It only reports.

Output:
  - Full CSV of every vaccination record (scripts/daysmart_vaccinations_<timestamp>.csv)
  - Printed summary of patients with 2+ records for the same vaccine type

SETUP: Credentials are read from environment variables (see .env.asm_daysmart).
Run: set -a && source .env.asm_daysmart && set +a && python3 scripts/daysmart_duplicate_vaccinations.py
"""

from __future__ import annotations

import csv
import os
import sys
import logging
from collections import defaultdict
from datetime import datetime

import requests

DS_CLIENT_ID     = os.environ["DS_CLIENT_ID"]
DS_CLIENT_SECRET = os.environ["DS_CLIENT_SECRET"]
DS_API_KEY       = os.environ["DS_API_KEY"]
DS_DOMAIN        = os.environ["DS_DOMAIN"]

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger(__name__)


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


def ds_paginate(token: str, endpoint: str) -> list[dict]:
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/{endpoint}"
    headers = {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
    }
    results = []
    page = 1
    while True:
        resp = requests.get(url, headers=headers, params={"page": page, "perPage": 200}, timeout=30)
        resp.raise_for_status()
        body = resp.json()["response"]
        results.extend(body.get("resources", []))
        meta = body.get("meta", {})
        if page >= meta.get("lastPage", 1):
            break
        page += 1
    log.info("  /%s → %d records", endpoint, len(results))
    return results


def ds_get_all_patients(token: str) -> dict[str, dict]:
    """
    Fetch every patient (any species/status) keyed by patient_id, with name + status.
    Uses the /patients endpoint (same one the medical sync script joins against) —
    the nested /clients->patients structure uses a different id scheme and does not
    match the patient ids referenced by /reminders.
    """
    raw = ds_paginate(token, "patients")
    patients = {}
    for p in raw:
        patients[p["id"]] = {
            "name": p.get("name", ""),
            "status": (p.get("status") or "").strip(),
        }
    log.info("DaySmart: %d total patients loaded.", len(patients))
    return patients


def fmt_date(iso_string: str | None) -> str:
    if not iso_string:
        return ""
    try:
        dt = datetime.fromisoformat(iso_string.replace("Z", "+00:00"))
        return dt.strftime("%m/%d/%Y")
    except Exception:
        return iso_string or ""


def build_vaccination_records(token: str, patients: dict[str, dict]) -> list[dict]:
    """Every given vaccination reminder, joined with patient info."""
    raw = ds_paginate(token, "reminders")
    records = []
    for r in raw:
        item = r.get("item") or {}
        if (item.get("type") or "").lower() != "vaccinations":
            continue
        given_date = r.get("givenDate", "")
        if not given_date:
            continue  # not yet administered

        patient_id = (r.get("patient") or {}).get("id", "")
        patient = patients.get(patient_id, {})

        records.append({
            "reminder_id":    r.get("id", ""),
            "patient_id":     patient_id,
            "patient_name":   patient.get("name", "(unknown patient)"),
            "patient_status": patient.get("status", ""),
            "vaccine_type":   item.get("label", ""),
            "given_date":     fmt_date(given_date),
            "given_date_raw": given_date,
            "due_date":       fmt_date(r.get("dueDate", "")),
            "note":           r.get("note", ""),
        })

    log.info("Vaccination records (given): %d", len(records))
    return records


def find_duplicate_groups(records: list[dict]) -> dict:
    """Group by (patient_id, vaccine_type). Groups with 2+ records are duplicates to review."""
    groups = defaultdict(list)
    for rec in records:
        key = (rec["patient_id"], rec["vaccine_type"].strip().lower())
        groups[key].append(rec)

    duplicates = {k: v for k, v in groups.items() if len(v) > 1}
    return duplicates


def print_report(duplicates: dict):
    if not duplicates:
        print("\n✓ No duplicate vaccination entries found (same patient + same vaccine type).")
        return

    total_dupe_records = sum(len(v) for v in duplicates.values())
    print(f"\n{'='*80}")
    print(f"  DUPLICATE VACCINATION REPORT")
    print(f"  {len(duplicates)} patient/vaccine groups with multiple entries  |  {total_dupe_records} records total")
    print(f"{'='*80}\n")

    # Sort by patient name for easy scanning
    sorted_groups = sorted(duplicates.items(), key=lambda kv: (kv[1][0]["patient_name"].lower(), kv[1][0]["vaccine_type"].lower()))

    for i, (key, recs) in enumerate(sorted_groups, 1):
        recs_sorted = sorted(recs, key=lambda r: r["given_date_raw"])
        print(f"  [{i}] {recs_sorted[0]['patient_name']}  —  {recs_sorted[0]['vaccine_type']}  ({len(recs_sorted)} entries)")
        print(f"       Status: {recs_sorted[0]['patient_status']}  |  Patient ID: {recs_sorted[0]['patient_id']}")
        for r in recs_sorted:
            print(f"       • Reminder ID {r['reminder_id']}  |  Given: {r['given_date'] or '(none)'}  |  Due: {r['due_date'] or '(none)'}  |  Note: {r['note'] or '—'}")
        print()

    print(f"{'='*80}")
    print(f"  Total groups with duplicates : {len(duplicates)}")
    print(f"  Total records involved       : {total_dupe_records}")
    print(f"{'='*80}\n")


CSV_COLUMNS = [
    "patient_name", "patient_status", "patient_id",
    "vaccine_type", "given_date", "due_date", "note", "reminder_id", "is_duplicate_group",
]


def export_full_csv(records: list[dict], duplicates: dict, output_path: str):
    dup_keys = set(duplicates.keys())
    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        # Sort by patient name, then vaccine type, then given date for easy scanning
        for r in sorted(records, key=lambda r: (r["patient_name"].lower(), r["vaccine_type"].lower(), r["given_date_raw"])):
            key = (r["patient_id"], r["vaccine_type"].strip().lower())
            writer.writerow({
                "patient_name":       r["patient_name"],
                "patient_status":     r["patient_status"],
                "patient_id":         r["patient_id"],
                "vaccine_type":       r["vaccine_type"],
                "given_date":         r["given_date"],
                "due_date":           r["due_date"],
                "note":               r["note"],
                "reminder_id":        r["reminder_id"],
                "is_duplicate_group": "YES" if key in dup_keys else "",
            })
    log.info("Full vaccination CSV exported → %s", output_path)


def main():
    log.info("=== DaySmart duplicate vaccination finder started ===")
    token = ds_get_token()

    log.info("Fetching all DaySmart patients …")
    patients = ds_get_all_patients(token)

    log.info("Fetching vaccination records …")
    records = build_vaccination_records(token, patients)

    duplicates = find_duplicate_groups(records)
    print_report(duplicates)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    csv_path = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        f"daysmart_vaccinations_{timestamp}.csv",
    )
    export_full_csv(records, duplicates, csv_path)
    log.info("=== Done ===")


if __name__ == "__main__":
    main()

"""
DaySmart Owner Diagnostic Report
----------------------------------
Reads a DaySmart "Active Patient List" export (.xlsx) and finds every
patient row whose "primary owner" cell is highlighted (an individual
foster's name instead of the shelter). Cross-checks each one against
DaySmart's live API to report which are still actually wrong right now
vs. already fixed since the spreadsheet was exported.

IMPORTANT — this is READ-ONLY. Investigation (2026-08-21) confirmed that
PUT /patients/{id} with a "client" (or "clients") field does NOT change
which client DaySmart flags as primary on an EXISTING patient — the API
call returns 200 "Record saved" but the patients[].clients[].isPrimary
data is unchanged afterward. Re-assigning a patient's primary owner in
DaySmart currently has to be done by hand in the DaySmart UI; there is
no working API path for it. (Ownership at CREATION time works fine —
see asm_to_daysmart_create_patients.py, which always creates new
patients under DS_SHELTER_CLIENT_ID.)

Run:  python3 scripts/ds_owner_diagnostic_report.py <path-to-xlsx>
"""

from __future__ import annotations

import argparse
import logging
import os
import sys
from datetime import datetime

import openpyxl
import requests

DS_CLIENT_ID         = os.environ["DS_CLIENT_ID"]
DS_CLIENT_SECRET     = os.environ["DS_CLIENT_SECRET"]
DS_API_KEY           = os.environ["DS_API_KEY"]
DS_DOMAIN            = os.environ["DS_DOMAIN"]
DS_SHELTER_CLIENT_ID = os.environ.get("DS_SHELTER_CLIENT_ID", "")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger(__name__)


def read_highlighted_owner_rows(path: str) -> list[dict]:
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb.active

    header_row_idx = None
    col_idx = {}
    for row in ws.iter_rows(min_row=1, max_row=10):
        labels = {(c.value or "").strip().lower() if isinstance(c.value, str) else "": c.column
                  for c in row}
        if "id" in labels and "primary owner" in labels:
            header_row_idx = row[0].row
            col_idx = labels
            break
    if header_row_idx is None:
        raise SystemExit("Could not find a header row containing 'ID' and 'primary owner' columns.")

    name_col  = col_idx.get("name")
    id_col    = col_idx["id"]
    owner_col = col_idx["primary owner"]

    results = []
    for row in ws.iter_rows(min_row=header_row_idx + 1, max_row=ws.max_row):
        pid = row[id_col - 1].value
        if pid is None:
            continue
        owner_cell = row[owner_col - 1]
        fill = owner_cell.fill
        is_highlighted = bool(fill and fill.patternType == "solid" and fill.fgColor.type == "theme")
        if not is_highlighted:
            continue
        results.append({
            "patient_id": str(pid),
            "name":       row[name_col - 1].value if name_col else None,
            "old_owner":  owner_cell.value,
        })
    return results


def ds_get_token() -> str:
    resp = requests.post(
        f"{DS_DOMAIN}/oauth/access_token",
        data={
            "grant_type": "client_credentials",
            "client_id": DS_CLIENT_ID,
            "client_secret": DS_CLIENT_SECRET,
            "scope": "APIService",
        },
        headers={"x-api-key": DS_CLIENT_SECRET, "Content-Type": "application/x-www-form-urlencoded"},
        timeout=15,
    )
    resp.raise_for_status()
    return resp.json()["access_token"]


def ds_get_all_patients(token: str) -> dict[str, dict]:
    """Keyed by the patient's "index" field — the "ID" column in the export.
    Note: this differs from the patient's "id" (an internal UUID-like string),
    and the index can shift over time if records are deleted/merged."""
    headers = {"Authorization": f"Bearer {token}", "x-api-key": DS_CLIENT_SECRET, "Accept": "application/json"}
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/patients"
    by_index: dict[str, dict] = {}
    page = 1
    while True:
        resp = requests.get(url, headers=headers, params={"page": page, "perPage": 200}, timeout=30)
        resp.raise_for_status()
        body = resp.json()["response"]
        for p in body.get("resources", []):
            by_index[str(p["index"])] = p
        if page >= body.get("meta", {}).get("lastPage", 1):
            break
        page += 1
    log.info("DaySmart: %d total patients fetched.", len(by_index))
    return by_index


def needs_fix(patient: dict, shelter_client_id: str) -> bool:
    primaries = [c for c in patient.get("clients", []) if c.get("isPrimary")]
    return not (len(primaries) == 1 and str(primaries[0].get("id")) == str(shelter_client_id))


def main():
    parser = argparse.ArgumentParser(
        description="Report which highlighted-owner patients still need manual correction in DaySmart's UI."
    )
    parser.add_argument("xlsx_path", help="Path to the DaySmart Active Patient List export (.xlsx)")
    args = parser.parse_args()

    if not DS_SHELTER_CLIENT_ID:
        log.error("DS_SHELTER_CLIENT_ID is not set in .env.asm_daysmart.")
        sys.exit(1)

    log.info("=== DaySmart owner diagnostic started at %s ===", datetime.utcnow().isoformat())

    rows = read_highlighted_owner_rows(args.xlsx_path)
    log.info("Spreadsheet: %d highlighted rows found.", len(rows))
    if not rows:
        return

    token = ds_get_token()
    patients = ds_get_all_patients(token)

    unmatched, already_correct, still_wrong = [], [], []
    for row in rows:
        p = patients.get(row["patient_id"])
        if p is None:
            unmatched.append(row)
            continue
        if needs_fix(p, DS_SHELTER_CLIENT_ID):
            primaries = [c for c in p.get("clients", []) if c.get("isPrimary")]
            still_wrong.append((row, p, primaries))
        else:
            already_correct.append((row, p))

    log.info("--- Summary ---")
    log.info("Already correct in DaySmart now (Sun Cities 4 Paws is sole primary): %d", len(already_correct))
    log.info("STILL WRONG — needs manual fix in DaySmart UI: %d", len(still_wrong))
    log.info("Spreadsheet ID not found in DaySmart (renamed/merged/deleted since export): %d", len(unmatched))

    if still_wrong:
        log.info("")
        log.info("Patients needing manual correction in DaySmart:")
        for row, p, primaries in still_wrong:
            current = ", ".join(f"{c.get('firstName')} {c.get('lastName')} ({c.get('status')})" for c in primaries) or "(none)"
            log.info("  index=%-6s %-35s currently primary: %s", row["patient_id"], p.get("name"), current)

    if unmatched:
        log.info("")
        log.info("Unmatched (spreadsheet ID not found — check by name):")
        for r in unmatched:
            log.info("  index=%-6s %s (was: %r)", r["patient_id"], r["name"], r["old_owner"])

    log.info("=== Done at %s ===", datetime.utcnow().isoformat())


if __name__ == "__main__":
    main()

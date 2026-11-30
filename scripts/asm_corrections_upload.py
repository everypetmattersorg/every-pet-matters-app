"""
DaySmart Corrections Upload
----------------------------
Reads a corrections spreadsheet (DOB, microchip, color) and applies the
values to matching DaySmart patient profiles, matched by ASM shelter code
embedded in the patient name (e.g. "Adele - S2026540" or "Mist S2026022").

Input spreadsheet columns: IN DS, ANIMALNAME, SHELTERCODE, DATEOFBIRTH,
NEUTEREDDATE, IDENTICHIPNUMBER, COLOR.

NEUTEREDDATE is intentionally ignored — DaySmart has no field to store a
spay/neuter date on the patient record (only altered status via `sex`,
which this script does not touch).

Rows marked IN DS = False are skipped (no DaySmart profile exists yet).

Run manually (dry run, default):  python3 scripts/asm_corrections_upload.py <path-to-xlsx>
Run manually (live):              python3 scripts/asm_corrections_upload.py <path-to-xlsx> --live
"""

from __future__ import annotations

import argparse
import logging
import os
import re
import sys
from datetime import datetime

import openpyxl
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

ASM_CODE_ANYWHERE = re.compile(r"\b([A-Z]\d{4,})\b")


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
    return resp.json()["access_token"]


def ds_get_all_patients(token: str) -> list[dict]:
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


def normalise(s: str) -> str:
    return (s or "").strip().lower().replace(" & ", " and ")


def build_asm_code_index(patients: list[dict]) -> dict[str, list[dict]]:
    """Map ASM code -> list of every DaySmart patient whose name contains it (may be >1)."""
    index: dict[str, list[dict]] = {}
    for p in patients:
        for m in ASM_CODE_ANYWHERE.finditer(p.get("name", "")):
            index.setdefault(m.group(1), []).append(p)
    dupes = {code: len(ps) for code, ps in index.items() if len(ps) > 1}
    if dupes:
        log.warning("ASM codes matched to more than one DaySmart patient in the account overall: %s", dupes)
    return index


def resolve_match(candidates: list[dict], row: dict) -> tuple[dict | None, str | None]:
    """
    Given every DaySmart patient sharing this ASM code, pick the one that matches
    the corrections row. Returns (patient_or_None, ambiguity_note_or_None).
    """
    if len(candidates) == 1:
        return candidates[0], None

    base_name = normalise(re.sub(r"[-]?\s*" + re.escape(row["code"]) + r"\s*$", "", row["name"] or ""))
    name_matches = [
        p for p in candidates
        if normalise(re.sub(ASM_CODE_ANYWHERE, "", p.get("name", "")).strip(" -")) == base_name
    ]
    if len(name_matches) == 1:
        return name_matches[0], None

    active_matches = [p for p in (name_matches or candidates) if p.get("status") == "Active"]
    if len(active_matches) == 1:
        return active_matches[0], "multiple DaySmart patients share this code; picked the Active one"

    names = ", ".join(f"{p.get('name')} [{p.get('status')}]" for p in candidates)
    return None, f"ambiguous — {len(candidates)} DaySmart patients share this code and none resolves uniquely: {names}"


def primary_client_id(patient: dict) -> str | None:
    clients = patient.get("clients") or []
    for c in clients:
        if c.get("isPrimary"):
            return c["id"]
    return clients[0]["id"] if clients else None


def parse_date(s) -> str | None:
    """Parse an M/D/YYYY (or similar) date and return DaySmart's expected ISO format."""
    if not s:
        return None
    if isinstance(s, datetime):
        return s.strftime("%Y-%m-%dT%H:%M:%S")
    s = str(s).strip()
    for fmt in ("%m/%d/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%dT%H:%M:%S")
        except ValueError:
            continue
    log.warning("Could not parse date %r — skipping.", s)
    return None


def read_corrections(path: str) -> list[dict]:
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb.active
    rows = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        in_ds, name, code, dob, neuter_date, chip, color = r[:7]
        if not code:
            continue
        rows.append({
            "in_ds": in_ds,
            "name": name,
            "code": str(code).strip(),
            "dob": dob,
            "chip": str(chip).strip() if chip else None,
            "color": str(color).strip() if color else None,
        })
    return rows


def diff_patient(patient: dict, row: dict) -> dict:
    """Return only the fields that differ between the current patient and the corrections row."""
    changes = {}

    new_dob = parse_date(row["dob"])
    cur_dob = patient.get("birthdate")
    cur_dob_norm = cur_dob[:10] if cur_dob else None
    new_dob_norm = new_dob[:10] if new_dob else None
    if new_dob and new_dob_norm != cur_dob_norm:
        changes["birthdate"] = (cur_dob, new_dob)

    if row["chip"] and row["chip"] != (patient.get("chip") or None):
        changes["chip"] = (patient.get("chip"), row["chip"])

    if row["color"] and row["color"] != (patient.get("color") or None):
        changes["color"] = (patient.get("color"), row["color"])

    return changes


def ds_update_patient(token: str, patient: dict, changes: dict) -> bool:
    client_id = primary_client_id(patient)
    if client_id is None:
        log.warning("Patient %s (%s) has no client — cannot update.", patient["id"], patient.get("name"))
        return False

    payload = {
        "name": patient["name"],
        "client": {"id": client_id},
        "species": {"id": patient["species"]["id"]},
        "sex": {"id": patient["sex"]["id"]},
        "breeds": [{"id": b["id"]} for b in patient.get("breeds", [])],
        "status": patient.get("status", "Active"),
        "color": patient.get("color", ""),
        "chip": patient.get("chip", ""),
    }
    if patient.get("birthdate"):
        payload["birthday"] = patient["birthdate"]

    if "birthdate" in changes:
        payload["birthday"] = changes["birthdate"][1]
    if "chip" in changes:
        payload["chip"] = changes["chip"][1]
    if "color" in changes:
        payload["color"] = changes["color"][1]

    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/patients/{patient['id']}"
    headers = {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    resp = requests.put(url, headers=headers, json=payload, timeout=15)
    if resp.status_code == 200:
        return True
    log.warning("Failed to update patient %s (%s): %s %s", patient["id"], patient.get("name"), resp.status_code, resp.text[:300])
    return False


def main():
    parser = argparse.ArgumentParser(description="Upload DOB/microchip/color corrections into matching DaySmart patient profiles.")
    parser.add_argument("xlsx_path", help="Path to the corrections .xlsx file")
    parser.add_argument("--live", action="store_true", help="Actually write changes. Default is dry run.")
    args = parser.parse_args()

    log.info("=== DaySmart corrections upload started at %s (live=%s) ===", datetime.utcnow().isoformat(), args.live)

    rows = read_corrections(args.xlsx_path)
    log.info("Corrections file: %d rows with a shelter code.", len(rows))

    not_in_ds = [r for r in rows if r["in_ds"] is not True]
    to_process = [r for r in rows if r["in_ds"] is True]
    log.info("Skipping %d rows marked IN DS = False (no DaySmart profile yet).", len(not_in_ds))

    token = ds_get_token()
    patients = ds_get_all_patients(token)
    index = build_asm_code_index(patients)

    unmatched = []
    ambiguous = []
    no_change = []
    to_update = []

    for row in to_process:
        candidates = index.get(row["code"])
        if not candidates:
            unmatched.append(row)
            continue
        patient, note = resolve_match(candidates, row)
        if patient is None:
            ambiguous.append((row, note))
            continue
        if note:
            log.warning("%s (%s): %s", row["name"], row["code"], note)
        changes = diff_patient(patient, row)
        if not changes:
            no_change.append(row)
            continue
        to_update.append((patient, row, changes))

    log.info("--- Summary ---")
    log.info("Matched with changes to apply: %d", len(to_update))
    log.info("Matched, already up to date:   %d", len(no_change))
    log.info("No DaySmart match found:       %d", len(unmatched))
    log.info("Ambiguous (skipped):           %d", len(ambiguous))

    if unmatched:
        log.info("Unmatched rows (no DaySmart patient found for this ASM code):")
        for r in unmatched:
            log.info("  %s (%s)", r["name"], r["code"])

    if ambiguous:
        log.info("Ambiguous rows (skipped — needs manual review):")
        for r, note in ambiguous:
            log.info("  %s (%s): %s", r["name"], r["code"], note)

    for patient, row, changes in to_update:
        parts = []
        for field, (old, new) in changes.items():
            parts.append(f"{field}: {old!r} -> {new!r}")
        prefix = "[DRY RUN] " if not args.live else ""
        log.info("%s%s (%s): %s", prefix, patient.get("name"), row["code"], "; ".join(parts))
        if args.live:
            success = ds_update_patient(token, patient, changes)
            if not success:
                log.warning("  Update failed for %s (%s)", patient.get("name"), row["code"])

    log.info("=== Done at %s ===", datetime.utcnow().isoformat())


if __name__ == "__main__":
    main()

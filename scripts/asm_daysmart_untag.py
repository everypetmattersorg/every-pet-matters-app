"""
ASM → DaySmart Untag Script
----------------------------
Finds all DaySmart feline patients whose name contains ' - ' (i.e. were
tagged with an ASM shelter code) and strips the suffix back to the original
name.

Example: "Biscuit - D2024001" → "Biscuit"

Run dry run:  python3 scripts/asm_daysmart_untag.py --dry-run
Run live:     python3 scripts/asm_daysmart_untag.py
"""

import argparse
import logging
import os
import re
import sys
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


def normalise(s: str) -> str:
    return (s or "").strip().lower().replace(" & ", " and ")


def ds_get_token() -> str:
    url = f"{DS_DOMAIN}/oauth/access_token"
    data = {
        "grant_type": "client_credentials",
        "client_id": DS_CLIENT_ID,
        "client_secret": DS_CLIENT_SECRET,
        "scope": "APIService",
    }
    headers = {
        "x-api-key": DS_CLIENT_SECRET,
        "Content-Type": "application/x-www-form-urlencoded",
        "Cache-Control": "no-cache",
    }
    log.info("Authenticating with DaySmart …")
    resp = requests.post(url, data=data, headers=headers, timeout=15)
    resp.raise_for_status()
    token = resp.json()["access_token"]
    log.info("DaySmart token obtained.")
    return token


def ds_get_all_patients(token: str) -> list[dict]:
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/clients"
    headers = {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
        "Cache-Control": "no-cache",
    }
    patients = []
    page = 1
    per_page = 200

    log.info("Fetching DaySmart clients/patients …")
    while True:
        params = {"page": page, "perPage": per_page}
        resp = requests.get(url, headers=headers, params=params, timeout=30)
        resp.raise_for_status()
        body = resp.json()["response"]
        resources = body.get("resources", [])

        for client in resources:
            for patient in client.get("patients", []):
                if normalise(patient.get("species", {}).get("label", "")).find("feline") != -1 \
                   or normalise(patient.get("species", {}).get("label", "")).find("cat") != -1:
                    patients.append({
                        "client_id": client["id"],
                        "patient_id": patient["id"],
                        "name": patient.get("name", ""),
                        "color": patient.get("color", ""),
                        "sex": patient.get("sex", {}).get("label", ""),
                        "species_id": patient.get("species", {}).get("id"),
                        "sex_id": patient.get("sex", {}).get("id"),
                        "breed_ids": [b["id"] for b in patient.get("breeds", [])],
                        "status": patient.get("status", "Active"),
                    })

        meta = body.get("meta", {})
        log.info("  Page %d/%d — %d patients so far", page, meta.get("lastPage", 1), len(patients))
        if page >= meta.get("lastPage", 1):
            break
        page += 1

    log.info("DaySmart: %d feline patients found.", len(patients))
    return patients


def ds_update_patient_name(token: str, patient: dict, new_name: str) -> bool:
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/patients/{patient['patient_id']}"
    headers = {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Cache-Control": "no-cache",
    }
    payload = {
        "name": new_name,
        "client": {"id": patient["client_id"]},
        "species": {"id": patient["species_id"]},
        "sex": {"id": patient["sex_id"]},
        "breeds": [{"id": bid} for bid in patient["breed_ids"]],
        "status": patient["status"],
    }
    resp = requests.put(url, headers=headers, json=payload, timeout=15)
    if resp.status_code == 200:
        return True
    log.warning("Failed to update patient %s: %s %s", patient["patient_id"], resp.status_code, resp.text)
    return False


def main():
    parser = argparse.ArgumentParser(description="Strip ASM shelter codes from DaySmart patient names.")
    parser.add_argument("--dry-run", action="store_true", help="Log intended changes without calling the update endpoint.")
    args = parser.parse_args()

    log.info("=== DaySmart untag started at %s (dry_run=%s) ===", datetime.utcnow().isoformat(), args.dry_run)

    token = ds_get_token()
    ds_patients = ds_get_all_patients(token)

    # Only strip names where the suffix after ' - ' is an ASM shelter code
    # (letter + 4-10 digits, e.g. S2026257, O2026088, T2024054, U2023003)
    asm_code_pattern = re.compile(r" - [A-Z]\d{4,10}$")
    tagged = [p for p in ds_patients if asm_code_pattern.search(p["name"])]
    log.info("Tagged patients to revert: %d", len(tagged))

    updated = 0
    failed = 0

    for p in tagged:
        original_name = p["name"].rsplit(" - ", 1)[0]
        if args.dry_run:
            log.info("[DRY RUN] Would revert '%s' → '%s'", p["name"], original_name)
            updated += 1
            continue

        log.info("Reverting '%s' → '%s'", p["name"], original_name)
        if ds_update_patient_name(token, p, original_name):
            updated += 1
        else:
            failed += 1

    log.info("--- Untag complete ---")
    log.info("%s: %d", "Would revert" if args.dry_run else "Reverted", updated)
    if failed:
        log.info("Failed: %d", failed)
    log.info("=== Done at %s ===", datetime.utcnow().isoformat())


if __name__ == "__main__":
    main()

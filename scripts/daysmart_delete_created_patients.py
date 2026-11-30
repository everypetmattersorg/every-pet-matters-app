"""
DaySmart — Delete ASM-created patients
---------------------------------------
Finds all patients under DS_SHELTER_CLIENT_ID whose name matches the pattern
"<Animal Name> - <ASMCODE>" (e.g. "Biscuit - A2024001") and deletes them.

This reverses the work done by asm_to_daysmart_create_patients.py.

Run (dry run — see what would be deleted):
  python3 scripts/daysmart_delete_created_patients.py --dry-run

Run (live — actually delete):
  python3 scripts/daysmart_delete_created_patients.py
"""

from __future__ import annotations

import argparse
import logging
import os
import re
import sys
from datetime import datetime, timezone

import requests

# ---------------------------------------------------------------------------
# Credentials
# ---------------------------------------------------------------------------

DS_CLIENT_ID         = os.environ["DS_CLIENT_ID"]
DS_CLIENT_SECRET     = os.environ["DS_CLIENT_SECRET"]
DS_API_KEY           = os.environ["DS_API_KEY"]
DS_DOMAIN            = os.environ["DS_DOMAIN"]
DS_SHELTER_CLIENT_ID = os.environ.get("DS_SHELTER_CLIENT_ID", "")

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger(__name__)

# Matches names like "Biscuit - A2024001" or "Luna - A0123456"
ASM_CODE_PATTERN = re.compile(r"\s*-\s*([A-Z]\d{4,})\s*$")


# ---------------------------------------------------------------------------
# DaySmart API helpers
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


def ds_get_shelter_patients(token: str, shelter_client_id: str) -> list[dict]:
    """Fetch patients belonging to the shelter client."""
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/clients"
    headers = {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
    }

    patients = []
    page = 1
    found_client = False

    while True:
        resp = requests.get(url, headers=headers, params={"page": page, "perPage": 200}, timeout=30)
        resp.raise_for_status()
        body = resp.json()["response"]

        for client in body.get("resources", []):
            if str(client["id"]) == str(shelter_client_id):
                found_client = True
                for p in client.get("patients", []):
                    patients.append({
                        "patient_id": p["id"],
                        "name": p.get("name", ""),
                        "client_id": client["id"],
                    })

        meta = body.get("meta", {})
        if page >= meta.get("lastPage", 1):
            break
        page += 1

    if not found_client:
        log.error("DS_SHELTER_CLIENT_ID='%s' not found in DaySmart.", shelter_client_id)
        sys.exit(1)

    log.info("Shelter client has %d total patients.", len(patients))
    return patients


def ds_delete_patient(token: str, patient_id: str, name: str) -> bool:
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/patients/{patient_id}"
    headers = {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
    }
    resp = requests.delete(url, headers=headers, timeout=15)
    if resp.status_code in (200, 204):
        return True
    log.warning(
        "  Failed to delete '%s' (id=%s): HTTP %s — %s",
        name, patient_id, resp.status_code, resp.text[:400],
    )
    return False


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(
        description="Delete DaySmart patients created by the ASM → DaySmart sync (Name - ASMCODE pattern)."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="List patients that would be deleted without actually deleting them.",
    )
    args = parser.parse_args()

    log.info(
        "=== DaySmart patient deletion started at %s (dry_run=%s) ===",
        datetime.now(timezone.utc).isoformat(), args.dry_run,
    )

    if not DS_SHELTER_CLIENT_ID:
        log.error("DS_SHELTER_CLIENT_ID is not set in environment.")
        sys.exit(1)

    token = ds_get_token()

    log.info("Fetching shelter client patients (client id: %s) …", DS_SHELTER_CLIENT_ID)
    all_patients = ds_get_shelter_patients(token, DS_SHELTER_CLIENT_ID)

    # Filter to only patients whose name ends with " - ASMCODE"
    to_delete = [p for p in all_patients if ASM_CODE_PATTERN.search(p["name"])]
    skip_count = len(all_patients) - len(to_delete)

    log.info(
        "Found %d patients matching ASM pattern; %d don't match (will be left alone).",
        len(to_delete), skip_count,
    )

    if not to_delete:
        log.info("Nothing to delete.")
        log.info("=== Done at %s ===", datetime.now(timezone.utc).isoformat())
        return

    if args.dry_run:
        log.info("[DRY RUN] Would delete the following %d patients:", len(to_delete))
        for p in to_delete:
            log.info("  id=%-10s  name='%s'", p["patient_id"], p["name"])
        log.info("[DRY RUN] No changes made. Re-run without --dry-run to delete.")
        log.info("=== Done at %s ===", datetime.now(timezone.utc).isoformat())
        return

    deleted = 0
    failed  = 0
    for p in to_delete:
        log.info("Deleting: '%s' (id=%s)", p["name"], p["patient_id"])
        if ds_delete_patient(token, str(p["patient_id"]), p["name"]):
            deleted += 1
        else:
            failed += 1

    log.info("--- Summary ---")
    log.info("Deleted:  %d", deleted)
    log.info("Failed:   %d", failed)
    log.info("Skipped (no ASM pattern): %d", skip_count)
    log.info("=== Done at %s ===", datetime.now(timezone.utc).isoformat())


if __name__ == "__main__":
    main()

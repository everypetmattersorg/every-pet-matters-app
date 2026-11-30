"""
ASM DS Records Deletion Script
--------------------------------
Reads animal IDs from a CSV and deletes each one from ASM via
the authenticated session endpoint (POST /animal mode=delete).

Skips any animal_id that is blank or already been deleted (404/error).

SETUP: Credentials are read from environment variables (see .env.asm_daysmart).
Run: python3 scripts/asm_delete_ds_records.py "/path/to/your.csv"
"""

import csv
import os
import sys
import logging
import time

import requests

# ---------------------------------------------------------------------------
# Credentials
# ---------------------------------------------------------------------------

ASM_BASE_URL = os.environ.get("ASM_BASE_URL", "https://us01d.sheltermanager.com")
ASM_ACCOUNT  = os.environ["ASM_ACCOUNT"]
ASM_USERNAME = os.environ["ASM_USERNAME"]
ASM_PASSWORD = os.environ["ASM_PASSWORD"]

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
# ASM session auth
# ---------------------------------------------------------------------------

def asm_login() -> requests.Session:
    session = requests.Session()
    resp = session.post(f"{ASM_BASE_URL}/login", data={
        "username": ASM_USERNAME,
        "password": ASM_PASSWORD,
        "database": ASM_ACCOUNT,
    }, headers={"Content-Type": "application/x-www-form-urlencoded"}, timeout=15)
    resp.raise_for_status()
    if "WRONGSERVER" in resp.text or "LOGIN" in resp.text.upper()[:200]:
        raise RuntimeError(f"ASM login failed: {resp.text[:200]}")
    log.info("ASM session authenticated as %s.", ASM_USERNAME)
    return session

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    if len(sys.argv) < 2:
        print("Usage: python3 asm_delete_ds_records.py <path_to_csv>")
        sys.exit(1)

    csv_path = sys.argv[1]
    log.info("Reading animal IDs from: %s", csv_path)

    animal_ids = []
    with open(csv_path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        for row in reader:
            aid = row.get("animal_id", "").strip()
            name = row.get("animal_name", "").strip()
            code = row.get("shelter_code", "").strip()
            if aid:
                animal_ids.append((aid, name, code))

    log.info("Found %d animals to delete.", len(animal_ids))

    session = asm_login()

    deleted = 0
    failed = []

    for animal_id, name, code in animal_ids:
        resp = session.post(f"{ASM_BASE_URL}/animal",
            data={"mode": "delete", "animalid": animal_id},
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=15)

        if resp.status_code == 200 and resp.text.strip() in ("", "None", "null"):
            log.info("Deleted  %-10s  %-8s  %s", animal_id, code, name)
            deleted += 1
        else:
            log.warning("Failed   %-10s  %-8s  %s  →  %s %s",
                        animal_id, code, name, resp.status_code, resp.text[:100])
            failed.append((animal_id, name, code))

        time.sleep(0.1)  # avoid hammering the server

    log.info("--- Done ---")
    log.info("Deleted : %d", deleted)
    log.info("Failed  : %d", len(failed))
    if failed:
        log.warning("Failed records:")
        for aid, name, code in failed:
            log.warning("  %s  %s  %s", aid, code, name)


if __name__ == "__main__":
    main()

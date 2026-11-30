"""
ASM DS Records Backup Export
-----------------------------
Pulls all shelter animals from ASM whose shelter code starts with "DS"
(DaySmart-imported records) and exports them to a CSV for review
before any deletion is performed.

SETUP: Credentials are read from environment variables (see .env.asm_daysmart).
Run: python3 scripts/asm_export_ds_records.py
"""

import csv
import os
import sys
import logging
from datetime import datetime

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
# Helpers
# ---------------------------------------------------------------------------

def fmt_date(val):
    if val and "T" in str(val):
        return str(val).split("T")[0]
    return val or ""


CSV_COLUMNS = [
    "animal_id",
    "shelter_code",
    "animal_name",
    "species",
    "animal_type",
    "breed",
    "color",
    "sex",
    "age_group",
    "date_of_birth",
    "date_brought_in",
    "most_recent_entry_date",
    "record_created_date",
    "location",
    "entry_reason",
    "entry_type",
    "microchip",
    "neutered",
]

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    log.info("Fetching shelter animals from ASM …")
    resp = requests.get(f"{ASM_BASE_URL}/service", params={
        "method":   "json_shelter_animals",
        "account":  ASM_ACCOUNT,
        "username": ASM_USERNAME,
        "password": ASM_PASSWORD,
    }, timeout=30)
    resp.raise_for_status()
    animals = resp.json()

    ds_animals = [a for a in animals if a.get("SHELTERCODE", "").upper().startswith("DS")]
    log.info("Total animals: %d  |  DS records found: %d", len(animals), len(ds_animals))

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    csv_path = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        f"asm_ds_backup_{timestamp}.csv",
    )

    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        for a in sorted(ds_animals, key=lambda x: x.get("SHELTERCODE", "")):
            writer.writerow({
                "animal_id":             a.get("ID", ""),
                "shelter_code":          a.get("SHELTERCODE", ""),
                "animal_name":           a.get("ANIMALNAME", ""),
                "species":               a.get("SPECIESNAME", ""),
                "animal_type":           a.get("ANIMALTYPENAME", ""),
                "breed":                 a.get("BREEDNAME", ""),
                "color":                 a.get("BASECOLOURNAME", ""),
                "sex":                   a.get("SEXNAME", ""),
                "age_group":             a.get("AGEGROUP", ""),
                "date_of_birth":         fmt_date(a.get("DATEOFBIRTH")),
                "date_brought_in":       fmt_date(a.get("DATEBROUGHTIN")),
                "most_recent_entry_date": fmt_date(a.get("MOSTRECENTENTRYDATE")),
                "record_created_date":   fmt_date(a.get("CREATEDDATE")),
                "location":              a.get("SHELTERLOCATIONNAME", ""),
                "entry_reason":          a.get("ENTRYREASONNAME", ""),
                "entry_type":            a.get("ENTRYTYPENAME", ""),
                "microchip":             a.get("IDENTICHIPNUMBER", ""),
                "neutered":              "Yes" if a.get("NEUTERED") else "No",
            })

    log.info("Backup CSV exported → %s", csv_path)
    log.info("Review this file before running the deletion script.")


if __name__ == "__main__":
    main()

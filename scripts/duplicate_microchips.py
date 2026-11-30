"""
Duplicate Microchip Finder (ASM + DaySmart)
----------------------------------------------
Finds microchip numbers that are assigned to more than one animal/patient —
a real data-integrity problem (usually a copy-paste error at intake), as
opposed to the same animal simply having its chip number recorded twice.

Checks both systems independently:
  - ASM:      IDENTICHIPNUMBER on shelter animals (json_shelter_animals)
  - DaySmart: chip field on patients (/patients)

READ-ONLY — does not modify either system.

SETUP: Credentials are read from environment variables (see .env.asm_daysmart).
Run: set -a && source .env.asm_daysmart && set +a && python3 scripts/duplicate_microchips.py
"""

from __future__ import annotations

import csv
import os
import sys
import logging
from collections import defaultdict
from datetime import datetime

import requests

ASM_BASE_URL = os.environ.get("ASM_BASE_URL", "https://us01d.sheltermanager.com")
ASM_ACCOUNT  = os.environ["ASM_ACCOUNT"]
ASM_USERNAME = os.environ["ASM_USERNAME"]
ASM_PASSWORD = os.environ["ASM_PASSWORD"]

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


# ---------------------------------------------------------------------------
# ASM
# ---------------------------------------------------------------------------

def asm_get_all_animals() -> list[dict]:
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


def normalise_chip(chip) -> str:
    """Strip whitespace/dashes so formatting differences don't hide a real duplicate."""
    return str(chip or "").strip().replace("-", "").replace(" ", "")


def find_asm_duplicate_chips(animals: list[dict]) -> dict[str, list[dict]]:
    by_chip = defaultdict(list)
    for a in animals:
        chip = normalise_chip(a.get("IDENTICHIPNUMBER"))
        if not chip:
            continue
        by_chip[chip].append(a)
    return {chip: recs for chip, recs in by_chip.items() if len(recs) > 1}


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
        headers={"x-api-key": DS_CLIENT_SECRET, "Content-Type": "application/x-www-form-urlencoded"},
        timeout=15,
    )
    resp.raise_for_status()
    log.info("DaySmart token obtained.")
    return resp.json()["access_token"]


def ds_get_all_patients(token: str) -> list[dict]:
    headers = {"Authorization": f"Bearer {token}", "x-api-key": DS_CLIENT_SECRET, "Accept": "application/json"}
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


def find_ds_duplicate_chips(patients: list[dict]) -> dict[str, list[dict]]:
    by_chip = defaultdict(list)
    for p in patients:
        chip = normalise_chip(p.get("chip"))
        if not chip:
            continue
        by_chip[chip].append(p)
    return {chip: recs for chip, recs in by_chip.items() if len(recs) > 1}


# ---------------------------------------------------------------------------
# Reporting
# ---------------------------------------------------------------------------

def print_asm_report(dupes: dict[str, list[dict]]):
    print(f"\n{'='*70}")
    print(f"  ASM — DUPLICATE MICROCHIP REPORT")
    print(f"{'='*70}")
    if not dupes:
        print("  ✓ No microchip number is assigned to more than one ASM animal.\n")
        return
    for i, (chip, recs) in enumerate(sorted(dupes.items()), 1):
        print(f"\n  [{i}] Chip {chip}  ({len(recs)} animals)")
        for a in recs:
            print(f"       • {a.get('ANIMALNAME','')}  ({a.get('SHELTERCODE','')})"
                  f"  {a.get('SPECIESNAME','')}  {a.get('SEXNAME','')}"
                  f"  status={a.get('ACTIVEMOVEMENTTYPENAME') or a.get('SHELTERLOCATIONNAME') or ''}")
    print(f"\n  Total duplicate chip numbers: {len(dupes)}\n{'='*70}\n")


def print_ds_report(dupes: dict[str, list[dict]]):
    print(f"\n{'='*70}")
    print(f"  DAYSMART — DUPLICATE MICROCHIP REPORT")
    print(f"{'='*70}")
    if not dupes:
        print("  ✓ No microchip number is assigned to more than one DaySmart patient.\n")
        return
    for i, (chip, recs) in enumerate(sorted(dupes.items()), 1):
        print(f"\n  [{i}] Chip {chip}  ({len(recs)} patients)")
        for p in recs:
            sp = (p.get("species") or {}).get("label", "")
            sx = (p.get("sex") or {}).get("label", "")
            print(f"       • {p.get('name','')}  id={p.get('id','')}  {sp}  {sx}  status={p.get('status','')}")
    print(f"\n  Total duplicate chip numbers: {len(dupes)}\n{'='*70}\n")


def export_csv(asm_dupes: dict, ds_dupes: dict, output_path: str):
    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["system", "chip", "animal_or_patient_name", "shelter_code_or_patient_id", "species", "sex", "status"])
        for chip, recs in sorted(asm_dupes.items()):
            for a in recs:
                writer.writerow(["ASM", chip, a.get("ANIMALNAME", ""), a.get("SHELTERCODE", ""),
                                  a.get("SPECIESNAME", ""), a.get("SEXNAME", ""),
                                  a.get("ACTIVEMOVEMENTTYPENAME") or a.get("SHELTERLOCATIONNAME") or ""])
        for chip, recs in sorted(ds_dupes.items()):
            for p in recs:
                writer.writerow(["DaySmart", chip, p.get("name", ""), p.get("id", ""),
                                  (p.get("species") or {}).get("label", ""),
                                  (p.get("sex") or {}).get("label", ""), p.get("status", "")])
    log.info("CSV exported → %s", output_path)


def main():
    log.info("=== Duplicate microchip finder started ===")

    log.info("Fetching ASM shelter animals …")
    animals = asm_get_all_animals()
    asm_dupes = find_asm_duplicate_chips(animals)

    token = ds_get_token()
    log.info("Fetching DaySmart patients …")
    patients = ds_get_all_patients(token)
    ds_dupes = find_ds_duplicate_chips(patients)

    print_asm_report(asm_dupes)
    print_ds_report(ds_dupes)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    csv_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"duplicate_microchips_{timestamp}.csv")
    export_csv(asm_dupes, ds_dupes, csv_path)
    log.info("=== Done ===")


if __name__ == "__main__":
    main()

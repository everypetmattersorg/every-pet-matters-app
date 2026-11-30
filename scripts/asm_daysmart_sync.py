"""
ASM → DaySmart Sync Script
---------------------------
Pulls cats from Shelter Manager (ASM), matches them to DaySmart patients
by name + color + sex, then appends the ASM shelter code to the DaySmart
patient name if it isn't already there.

Example: "Biscuit" → "Biscuit - D2024001"

SETUP: Credentials are read from environment variables (see .env.asm_daysmart).
Run manually (dry run):  python3 scripts/asm_daysmart_sync.py --dry-run
Run manually (live):     python3 scripts/asm_daysmart_sync.py
Scheduled:    Every day at 4PM Arizona time (23:00 UTC) via Cowork.
"""

import argparse
import logging
import os
import sys
from datetime import datetime

import requests

# ---------------------------------------------------------------------------
# Credentials — loaded from environment (see .env.asm_daysmart)
# ---------------------------------------------------------------------------

ASM_BASE_URL = os.environ.get("ASM_BASE_URL", "https://service.sheltermanager.com")
ASM_ACCOUNT  = os.environ["ASM_ACCOUNT"]
ASM_USERNAME = os.environ["ASM_USERNAME"]
ASM_PASSWORD = os.environ["ASM_PASSWORD"]

DS_CLIENT_ID = os.environ["DS_CLIENT_ID"]
DS_CLIENT_SECRET = os.environ["DS_CLIENT_SECRET"]
DS_API_KEY = os.environ["DS_API_KEY"]
DS_DOMAIN = os.environ["DS_DOMAIN"]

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
# Normalisation helpers
# ---------------------------------------------------------------------------

def normalise(s: str) -> str:
    """Lowercase, strip whitespace, and normalise '&' → 'and' for fuzzy comparison."""
    return (s or "").strip().lower().replace(" & ", " and ")


def sex_label(s: str) -> str:
    """Collapse ASM sex names to M/F for comparison with DaySmart."""
    s = normalise(s)
    if s.startswith("m"):
        return "m"
    if s.startswith("f"):
        return "f"
    return s


def ds_sex_label(s: str) -> str:
    """Collapse DaySmart sex labels (e.g. 'Female (intact)') to M/F."""
    s = normalise(s)
    if s.startswith("m"):
        return "m"
    if s.startswith("f"):
        return "f"
    return s

# ---------------------------------------------------------------------------
# ASM helpers
# ---------------------------------------------------------------------------

def asm_get_shelter_cats() -> list[dict]:
    """
    Fetch all current shelter animals from ASM and return only cats.
    Uses json_shelter_animals which includes all animals currently on shelter.
    """
    url = f"{ASM_BASE_URL}/service"
    params = {
        "method": "json_shelter_animals",
        "account": ASM_ACCOUNT,
        "username": ASM_USERNAME,
        "password": ASM_PASSWORD,
    }
    log.info("Fetching shelter animals from ASM …")
    resp = requests.get(url, params=params, timeout=30)
    resp.raise_for_status()

    animals = resp.json()
    cats = [
        a for a in animals
        if normalise(a.get("ANIMALTYPENAME", "")).find("cat") != -1
        or normalise(a.get("SPECIESNAME", "")).find("cat") != -1
        or a.get("SPECIESID") == 2  # 2 is typically Feline in ASM
    ]
    log.info("ASM returned %d animals, %d are cats.", len(animals), len(cats))
    return cats

# ---------------------------------------------------------------------------
# DaySmart helpers
# ---------------------------------------------------------------------------

def ds_get_token() -> str:
    """Obtain a DaySmart OAuth2 bearer token."""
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
    """
    Fetch all patients (cats) from DaySmart.
    DaySmart patients live inside client records; we page through /clients
    and collect every patient whose species is Feline.
    """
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
    """
    Update a DaySmart patient's name.
    DaySmart's PUT replaces the whole record, so required fields
    (species, sex, breeds, status) must be sent back alongside the new name.
    """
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

# ---------------------------------------------------------------------------
# Matching logic
# ---------------------------------------------------------------------------

def already_has_asm_id(name: str) -> bool:
    """
    Returns True if the DaySmart patient name already contains an ASM ID
    (pattern: ends with ' - <code>').
    """
    # ASM shelter codes look like D2024001, A2023012, etc.
    # We treat any name containing ' - ' as already tagged.
    return " - " in name


def build_ds_index(ds_patients: list[dict]) -> dict:
    """
    Build a lookup dict keyed by (normalised_name, normalised_color, sex_initial)
    pointing to the DaySmart patient record.
    Only includes patients that don't already have an ASM ID appended.
    """
    index = {}
    for p in ds_patients:
        if already_has_asm_id(p["name"]):
            continue
        key = (
            normalise(p["name"]),
            normalise(p["color"]),
            ds_sex_label(p["sex"]),
        )
        index[key] = p
    return index

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(description="Sync ASM shelter codes into DaySmart patient names.")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Log intended matches/renames without calling the DaySmart update endpoint.",
    )
    args = parser.parse_args()

    log.info("=== ASM → DaySmart sync started at %s (dry_run=%s) ===", datetime.utcnow().isoformat(), args.dry_run)

    # 1. Get ASM cats
    asm_cats = asm_get_shelter_cats()

    # 2. Get DaySmart token + patients
    token = ds_get_token()
    ds_patients = ds_get_all_patients(token)

    # 3. Build DaySmart lookup
    ds_index = build_ds_index(ds_patients)
    log.info("DaySmart patients without ASM ID: %d", len(ds_index))

    # 4. Match and update
    matched = 0
    skipped_already_tagged = 0
    unmatched = []

    for cat in asm_cats:
        asm_name   = cat.get("ANIMALNAME", "")
        asm_color  = cat.get("BASECOLOURNAME", "")
        asm_sex    = cat.get("SEXNAME", "")
        asm_code   = cat.get("SHELTERCODE", "")

        key = (normalise(asm_name), normalise(asm_color), sex_label(asm_sex))
        ds_match = ds_index.get(key)

        if ds_match is None:
            # Check if it's already tagged (already synced previously)
            already_tagged = any(
                normalise(p["name"]).startswith(normalise(asm_name) + " - ")
                for p in ds_patients
            )
            if already_tagged:
                skipped_already_tagged += 1
            else:
                unmatched.append(f"{asm_name} ({asm_color}, {asm_sex}) [{asm_code}]")
            continue

        new_name = f"{asm_name} - {asm_code}"
        if args.dry_run:
            log.info("[DRY RUN] Would update DaySmart patient '%s' → '%s'", ds_match["name"], new_name)
            matched += 1
            continue

        log.info("Updating DaySmart patient '%s' → '%s'", ds_match["name"], new_name)
        success = ds_update_patient_name(token, ds_match, new_name)
        if success:
            matched += 1

    # 5. Report
    log.info("--- Sync complete ---")
    log.info("Matched%s: %d", " (would update)" if args.dry_run else " and updated", matched)
    log.info("Already tagged (skipped): %d", skipped_already_tagged)
    log.info("No DaySmart match found: %d", len(unmatched))
    if unmatched:
        log.info("Unmatched ASM cats:")
        for u in unmatched:
            log.info("  %s", u)

    log.info("=== Done at %s ===", datetime.utcnow().isoformat())


if __name__ == "__main__":
    main()

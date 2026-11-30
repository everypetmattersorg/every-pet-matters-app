"""
ASM Duplicate Animal Finder
-----------------------------
Pulls all shelter animals from Shelter Manager (ASM) and identifies
duplicates based on animal name using exact and fuzzy matching.

Output: prints a report and exports a CSV with ASM animal IDs,
shelter codes, and full animal details for each duplicate group.

SETUP: Credentials are read from environment variables (see .env.asm_daysmart).
Run: python3 scripts/asm_find_duplicates.py
"""

import csv
import os
import sys
import logging
from collections import defaultdict
from datetime import datetime

import requests

# ---------------------------------------------------------------------------
# Credentials — loaded from environment (see .env.asm_daysmart)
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
# ASM helpers
# ---------------------------------------------------------------------------

def asm_get_all_animals() -> list[dict]:
    """Fetch all current shelter animals from ASM."""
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
    # Filter out DaySmart-imported records (shelter codes prefixed with "DS")
    filtered = [a for a in animals if not a.get("SHELTERCODE", "").upper().startswith("DS")]
    log.info("ASM returned %d animals (%d after removing DS-imported records).", len(animals), len(filtered))
    return filtered

# ---------------------------------------------------------------------------
# Duplicate detection
# ---------------------------------------------------------------------------

FUZZY_THRESHOLD = 0.82


def _norm(s: str) -> str:
    return s.strip().lower()


def find_duplicates(animals: list[dict]) -> dict:
    """
    Groups animals into duplicate sets via two passes:

    1. Exact match  — same normalised name (case/whitespace only)
    2. Fuzzy match  — SequenceMatcher ratio >= FUZZY_THRESHOLD

    Returns a dict of {representative_name: {records, match_type}}
    for every group with 2+ members.
    """
    from difflib import SequenceMatcher

    parent = {a["ID"]: a["ID"] for a in animals}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(x, y):
        parent[find(x)] = find(y)

    norms = {a["ID"]: _norm(a.get("ANIMALNAME", "")) for a in animals}

    # Pass 1 — exact match
    by_exact = defaultdict(list)
    for a in animals:
        by_exact[norms[a["ID"]]].append(a["ID"])
    for ids in by_exact.values():
        for aid in ids[1:]:
            union(ids[0], aid)

    # Pass 2 — phrase/substring match
    for i, a in enumerate(animals):
        na = norms[a["ID"]]
        for b in animals[i + 1:]:
            nb = norms[b["ID"]]
            if na == nb:
                continue
            if na in nb or nb in na:
                union(a["ID"], b["ID"])

    # Pass 3 — fuzzy similarity
    for i, a in enumerate(animals):
        na = norms[a["ID"]]
        for b in animals[i + 1:]:
            if find(a["ID"]) == find(b["ID"]):
                continue
            nb = norms[b["ID"]]
            ratio = SequenceMatcher(None, na, nb).ratio()
            if ratio >= FUZZY_THRESHOLD:
                union(a["ID"], b["ID"])

    # Build groups
    groups = defaultdict(list)
    for a in animals:
        groups[find(a["ID"])].append(a)

    def match_type(records):
        names = [_norm(r.get("ANIMALNAME", "")) for r in records]
        if len(set(names)) == 1:
            return "exact"
        for i, na in enumerate(names):
            for nb in names[i + 1:]:
                if na in nb or nb in na:
                    return "phrase"
        return "fuzzy"

    result = {}
    for root, records in groups.items():
        if len(records) < 2:
            continue
        label = records[0].get("ANIMALNAME", "")
        mtype = match_type(records)
        result[label] = {"records": records, "match_type": mtype}

    return result

# ---------------------------------------------------------------------------
# Report
# ---------------------------------------------------------------------------

def print_report(duplicates: dict):
    if not duplicates:
        print("\n✓ No duplicate animal names found.")
        return

    total_dupes = sum(len(v["records"]) for v in duplicates.values())
    counts = {"exact": 0, "phrase": 0, "fuzzy": 0}
    for v in duplicates.values():
        counts[v["match_type"]] += 1

    print(f"\n{'='*70}")
    print(f"  ASM DUPLICATE ANIMAL REPORT")
    print(f"  {len(duplicates)} duplicate name groups  |  {total_dupes} total records affected")
    print(f"  exact={counts['exact']}  phrase={counts['phrase']}  fuzzy={counts['fuzzy']}")
    print(f"{'='*70}\n")

    order = {"exact": 0, "phrase": 1, "fuzzy": 2}
    sorted_groups = sorted(duplicates.items(), key=lambda x: (order[x[1]["match_type"]], x[0].lower()))

    for i, (name, group) in enumerate(sorted_groups, 1):
        records = group["records"]
        mtype = group["match_type"].upper()
        print(f"  [{i}] \"{name}\"  ({len(records)} records)  [{mtype}]")
        for r in records:
            print(f"       • Animal ID    : {r['ID']}")
            print(f"         Shelter Code : {r.get('SHELTERCODE', '')}")
            print(f"         Name         : {r.get('ANIMALNAME', '')}")
            print(f"         Species      : {r.get('SPECIESNAME', '')}")
            print(f"         Breed        : {r.get('BREEDNAME', '')}")
            print(f"         Color        : {r.get('BASECOLOURNAME', '')}")
            print(f"         Sex          : {r.get('SEXNAME', '')}")
            print(f"         Age Group    : {r.get('AGEGROUP', '')}")
            print(f"         Location     : {r.get('SHELTERLOCATIONNAME', '')}")
            print()

    print(f"{'='*70}")
    print(f"  Total duplicate groups : {len(duplicates)}")
    print(f"  Total affected records : {total_dupes}")
    print(f"  Breakdown  →  exact: {counts['exact']}  |  phrase: {counts['phrase']}  |  fuzzy: {counts['fuzzy']}")
    print(f"{'='*70}\n")

# ---------------------------------------------------------------------------
# CSV export
# ---------------------------------------------------------------------------

CSV_COLUMNS = [
    "group_id",
    "match_type",
    "animal_id",
    "shelter_code",
    "animal_name",
    "species",
    "breed",
    "color",
    "sex",
    "age_group",
    "date_of_birth",
    "date_brought_in",
    "most_recent_entry_date",
    "record_created_date",
    "location",
    "animal_type",
]


def export_csv(duplicates: dict, output_path: str):
    order = {"exact": 0, "phrase": 1, "fuzzy": 2}
    sorted_groups = sorted(
        duplicates.items(),
        key=lambda x: (order[x[1]["match_type"]], x[0].lower()),
    )

    with open(output_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        for group_num, (_, group) in enumerate(sorted_groups, 1):
            for r in group["records"]:
                def fmt(val):
                    if val and "T" in str(val):
                        return str(val).split("T")[0]
                    return val or ""

                writer.writerow({
                    "group_id":             group_num,
                    "match_type":           group["match_type"],
                    "animal_id":            r.get("ID", ""),
                    "shelter_code":         r.get("SHELTERCODE", ""),
                    "animal_name":          r.get("ANIMALNAME", ""),
                    "species":              r.get("SPECIESNAME", ""),
                    "breed":                r.get("BREEDNAME", ""),
                    "color":                r.get("BASECOLOURNAME", ""),
                    "sex":                  r.get("SEXNAME", ""),
                    "age_group":            r.get("AGEGROUP", ""),
                    "date_of_birth":        fmt(r.get("DATEOFBIRTH")),
                    "date_brought_in":      fmt(r.get("DATEBROUGHTIN")),
                    "most_recent_entry_date": fmt(r.get("MOSTRECENTENTRYDATE")),
                    "record_created_date":  fmt(r.get("CREATEDDATE")),
                    "location":             r.get("SHELTERLOCATIONNAME", ""),
                    "animal_type":          r.get("ANIMALTYPENAME", ""),
                })

    log.info("CSV exported → %s", output_path)

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    log.info("=== ASM duplicate finder started ===")
    animals = asm_get_all_animals()
    duplicates = find_duplicates(animals)
    print_report(duplicates)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    csv_path = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        f"asm_duplicates_{timestamp}.csv",
    )
    export_csv(duplicates, csv_path)
    log.info("=== Done ===")


if __name__ == "__main__":
    main()

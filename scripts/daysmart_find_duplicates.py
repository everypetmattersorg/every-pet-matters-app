"""
DaySmart Duplicate Patient Finder
-----------------------------------
Pulls all feline patients from DaySmart and identifies duplicates
based on patient name (case-insensitive, whitespace-trimmed).

Output: prints a report of all duplicate name groups with patient
and client details so you can decide which records to merge/remove.

SETUP: Credentials are read from environment variables (see .env.asm_daysmart).
Run: python3 scripts/daysmart_find_duplicates.py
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

DS_CLIENT_ID     = os.environ["DS_CLIENT_ID"]
DS_CLIENT_SECRET = os.environ["DS_CLIENT_SECRET"]
DS_API_KEY       = os.environ["DS_API_KEY"]
DS_DOMAIN        = os.environ["DS_DOMAIN"]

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
# DaySmart helpers
# ---------------------------------------------------------------------------

def ds_get_token() -> str:
    url = f"{DS_DOMAIN}/oauth/access_token"
    resp = requests.post(url, data={
        "grant_type": "client_credentials",
        "client_id": DS_CLIENT_ID,
        "client_secret": DS_CLIENT_SECRET,
        "scope": "APIService",
    }, headers={
        "x-api-key": DS_CLIENT_SECRET,
        "Content-Type": "application/x-www-form-urlencoded",
        "Cache-Control": "no-cache",
    }, timeout=15)
    resp.raise_for_status()
    log.info("DaySmart token obtained.")
    return resp.json()["access_token"]


def ds_get_all_patients(token: str) -> list[dict]:
    """Fetch every feline patient from DaySmart across all pages."""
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

    log.info("Fetching all DaySmart clients/patients …")
    while True:
        resp = requests.get(url, headers=headers, params={"page": page, "perPage": per_page}, timeout=30)
        resp.raise_for_status()
        body = resp.json()["response"]
        resources = body.get("resources", [])

        for client in resources:
            for patient in client.get("patients", []):
                species_label = (patient.get("species") or {}).get("label", "")
                if "feline" in species_label.lower() or "cat" in species_label.lower():
                    patients.append({
                        "patient_id":  patient["id"],
                        "patient_name": patient.get("name", ""),
                        "color":        patient.get("color", ""),
                        "sex":          (patient.get("sex") or {}).get("label", ""),
                        "status":       patient.get("status", ""),
                        "breeds":       ", ".join(b["label"] for b in patient.get("breeds", [])),
                        "client_id":    client["id"],
                        "client_name":  f"{client.get('firstName', '')} {client.get('lastName', '')}".strip(),
                        "client_email": client.get("email", ""),
                        "client_phone": client.get("phone", ""),
                    })

        meta = body.get("meta", {})
        log.info("  Page %d/%d — %d patients so far", page, meta.get("lastPage", 1), len(patients))
        if page >= meta.get("lastPage", 1):
            break
        page += 1

    log.info("DaySmart: %d feline patients found total.", len(patients))
    return patients

# ---------------------------------------------------------------------------
# Duplicate detection
# ---------------------------------------------------------------------------

FUZZY_THRESHOLD = 0.82  # similarity ratio 0–1; lower = more matches, higher = stricter


def _norm(s: str) -> str:
    return s.strip().lower()


def find_duplicates(patients: list[dict]) -> dict:
    """
    Groups patients into duplicate sets via three passes:

    1. Exact match     — same normalised name (case/whitespace only)
    2. Phrase match    — one name is wholly contained within another
                         (catches "Biscuit" vs "Biscuit - S2026232")
    3. Fuzzy match     — SequenceMatcher ratio >= FUZZY_THRESHOLD
                         (catches "Stormy" vs "Stormy 26", typos, etc.)

    Returns a dict of {representative_name: [patient, ...]} for every
    group with 2+ members. Each patient appears in at most one group
    (the first group it's assigned to wins, to avoid overlap).
    """
    from difflib import SequenceMatcher

    # Union-Find for grouping
    parent = {p["patient_id"]: p["patient_id"] for p in patients}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(x, y):
        parent[find(x)] = find(y)

    norms = {p["patient_id"]: _norm(p["patient_name"]) for p in patients}

    # Pass 1 — exact match
    by_exact = defaultdict(list)
    for p in patients:
        by_exact[norms[p["patient_id"]]].append(p["patient_id"])
    for ids in by_exact.values():
        for pid in ids[1:]:
            union(ids[0], pid)

    # Pass 2 — phrase/substring match
    ids_list = list(patients)
    for i, a in enumerate(ids_list):
        na = norms[a["patient_id"]]
        for b in ids_list[i + 1:]:
            nb = norms[b["patient_id"]]
            if na == nb:
                continue  # already handled
            if na in nb or nb in na:
                union(a["patient_id"], b["patient_id"])

    # Pass 3 — fuzzy similarity
    for i, a in enumerate(ids_list):
        na = norms[a["patient_id"]]
        for b in ids_list[i + 1:]:
            if find(a["patient_id"]) == find(b["patient_id"]):
                continue  # already in same group
            nb = norms[b["patient_id"]]
            ratio = SequenceMatcher(None, na, nb).ratio()
            if ratio >= FUZZY_THRESHOLD:
                union(a["patient_id"], b["patient_id"])

    # Build groups from union-find roots
    groups = defaultdict(list)
    pid_to_patient = {p["patient_id"]: p for p in patients}
    for p in patients:
        groups[find(p["patient_id"])].append(p)

    # Annotate each record with which match type brought it into the group
    def match_type(records):
        names = [_norm(r["patient_name"]) for r in records]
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
        label = records[0]["patient_name"]
        mtype = match_type(records)
        result[label] = {"records": records, "match_type": mtype}

    return result

# ---------------------------------------------------------------------------
# Report
# ---------------------------------------------------------------------------

def print_report(duplicates: dict):
    if not duplicates:
        print("\n✓ No duplicate patient names found.")
        return

    total_dupes = sum(len(v["records"]) for v in duplicates.values())
    counts = {"exact": 0, "phrase": 0, "fuzzy": 0}
    for v in duplicates.values():
        counts[v["match_type"]] += 1

    print(f"\n{'='*70}")
    print(f"  DUPLICATE PATIENT REPORT")
    print(f"  {len(duplicates)} duplicate name groups  |  {total_dupes} total records affected")
    print(f"  exact={counts['exact']}  phrase={counts['phrase']}  fuzzy={counts['fuzzy']}")
    print(f"{'='*70}\n")

    # Sort: exact first, then phrase, then fuzzy; alphabetical within each tier
    order = {"exact": 0, "phrase": 1, "fuzzy": 2}
    sorted_groups = sorted(duplicates.items(), key=lambda x: (order[x[1]["match_type"]], x[0].lower()))

    for i, (name, group) in enumerate(sorted_groups, 1):
        records = group["records"]
        mtype = group["match_type"].upper()
        print(f"  [{i}] \"{name}\"  ({len(records)} records)  [{mtype}]")
        for r in records:
            print(f"       • Patient ID : {r['patient_id']}")
            print(f"         Name       : {r['patient_name']}")
            print(f"         Color/Sex  : {r['color']} / {r['sex']}")
            print(f"         Breed      : {r['breeds']}")
            print(f"         Status     : {r['status']}")
            print(f"         Client     : {r['client_name']} ({r['client_email'] or r['client_phone'] or 'no contact'})")
            print(f"         Client ID  : {r['client_id']}")
            print()

    print(f"{'='*70}")
    print(f"  Total duplicate groups : {len(duplicates)}")
    print(f"  Total affected records : {total_dupes}")
    print(f"  Breakdown  →  exact: {counts['exact']}  |  phrase: {counts['phrase']}  |  fuzzy: {counts['fuzzy']}")
    print(f"{'='*70}\n")

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

CSV_COLUMNS = [
    "group_id",
    "match_type",
    "patient_name",
    "patient_id",
    "color",
    "sex",
    "breeds",
    "status",
    "client_id",
    "client_name",
    "client_email",
    "client_phone",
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
                writer.writerow({
                    "group_id":     group_num,
                    "match_type":   group["match_type"],
                    "patient_name": r["patient_name"],
                    "patient_id":   r["patient_id"],
                    "color":        r["color"],
                    "sex":          r["sex"],
                    "breeds":       r["breeds"],
                    "status":       r["status"],
                    "client_id":    r["client_id"],
                    "client_name":  r["client_name"],
                    "client_email": r["client_email"],
                    "client_phone": r["client_phone"],
                })

    log.info("CSV exported → %s", output_path)


def main():
    log.info("=== DaySmart duplicate finder started ===")
    token = ds_get_token()
    patients = ds_get_all_patients(token)
    duplicates = find_duplicates(patients)
    print_report(duplicates)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    csv_path = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        f"daysmart_duplicates_{timestamp}.csv",
    )
    export_csv(duplicates, csv_path)
    log.info("=== Done ===")


if __name__ == "__main__":
    main()

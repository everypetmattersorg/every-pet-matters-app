#!/usr/bin/env python3
"""
Strip ' 4 Paws' suffix from DaySmart patient names.

Usage:
  python3 scripts/ds_strip_4paws_suffix.py            # dry-run (safe, no changes)
  python3 scripts/ds_strip_4paws_suffix.py --apply    # rename for real
"""

import argparse
import logging
import os
import re
import sys
import time

import requests

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger(__name__)

DS_DOMAIN        = os.environ["DS_DOMAIN"]
DS_API_KEY       = os.environ["DS_API_KEY"]
DS_CLIENT_ID     = os.environ["DS_CLIENT_ID"]
DS_CLIENT_SECRET = os.environ["DS_CLIENT_SECRET"]

SUFFIX_PATTERN = re.compile(r"\s*4 Paws\s*$", re.IGNORECASE)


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


def ds_get_headers(token: str) -> dict:
    return {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
        "Content-Type": "application/json",
    }


def ds_all_patients(token: str) -> list[dict]:
    headers = ds_get_headers(token)
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/patients"
    patients = []
    page = 1
    while True:
        resp = requests.get(url, headers=headers, params={"page": page, "perPage": 200}, timeout=30)
        resp.raise_for_status()
        body = resp.json()["response"]
        resources = body.get("resources", [])
        patients.extend(resources)
        if page >= body.get("meta", {}).get("lastPage", 1):
            break
        page += 1
    log.info("Fetched %d total DaySmart patients.", len(patients))
    return patients


def ds_rename_patient(token: str, patient_id: str, new_name: str) -> bool:
    headers = ds_get_headers(token)
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/patients/{patient_id}"
    resp = requests.patch(url, headers=headers, json={"name": new_name}, timeout=15)
    if resp.status_code in (200, 204):
        return True
    log.warning("  PATCH failed (status %d): %s", resp.status_code, resp.text[:200])
    return False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true",
                        help="Actually rename patients (default is dry-run)")
    args = parser.parse_args()

    dry_run = not args.apply

    if dry_run:
        log.info("=== DRY RUN — no changes will be made. Pass --apply to rename. ===")
    else:
        log.info("=== LIVE RUN — renaming patients in DaySmart ===")

    token = ds_get_token()
    patients = ds_all_patients(token)

    to_rename = []
    for p in patients:
        name = p.get("name", "")
        if SUFFIX_PATTERN.search(name):
            new_name = SUFFIX_PATTERN.sub("", name).strip()
            to_rename.append({"id": p["id"], "old_name": name, "new_name": new_name})

    log.info("Found %d patients with ' 4 Paws' suffix.", len(to_rename))

    if not to_rename:
        log.info("Nothing to rename. Done.")
        return

    print("\n{:<55} -> {}".format("CURRENT NAME", "NEW NAME"))
    print("-" * 100)
    for r in to_rename:
        print(f"  {r['old_name']:<53} -> {r['new_name']}")

    if dry_run:
        print(f"\nDry-run complete. {len(to_rename)} patients would be renamed.")
        print("Run with --apply to make changes.")
        return

    print(f"\nRenaming {len(to_rename)} patients...")
    success = 0
    failed = 0
    for r in to_rename:
        log.info("  Renaming: %s -> %s", r["old_name"], r["new_name"])
        ok = ds_rename_patient(token, r["id"], r["new_name"])
        if ok:
            success += 1
        else:
            failed += 1
        time.sleep(0.3)  # be polite to the API

    log.info("=== Done. Renamed: %d  Failed: %d ===", success, failed)
    if failed:
        log.warning("Some renames failed — check warnings above.")
        sys.exit(1)


if __name__ == "__main__":
    main()

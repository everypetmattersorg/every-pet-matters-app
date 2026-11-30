"""
DaySmart Categories Report
--------------------------
Pulls all invoice-item categories and vaccination reminder types from DaySmart,
matches each to its animal (with ASM code when available), and writes a CSV
you can open or import into ASM for review.

Output: scripts/output/daysmart_categories_<date>.csv

Run:
  export $(grep -v '^#' .env.asm_daysmart | xargs)
  python3 scripts/daysmart_categories_report.py
"""

from __future__ import annotations

import csv
import logging
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import requests

# ---------------------------------------------------------------------------
# Credentials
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
# Helpers
# ---------------------------------------------------------------------------

ASM_CODE_PATTERN = re.compile(r"\s*-\s*([A-Z]\d{4,})\s*$")

def extract_asm_code(patient_name: str) -> str | None:
    m = ASM_CODE_PATTERN.search(patient_name)
    return m.group(1) if m else None

def fmt_date(iso_string: str | None) -> str:
    if not iso_string:
        return ""
    try:
        dt = datetime.fromisoformat(iso_string.replace("Z", "+00:00"))
        return dt.strftime("%m/%d/%Y")
    except Exception:
        return ""

# ---------------------------------------------------------------------------
# DaySmart API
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


def ds_paginate(token: str, endpoint: str, extra_params: dict = {}) -> list[dict]:
    url = f"{DS_DOMAIN}/api/1.0.0/{DS_API_KEY}/{endpoint}"
    headers = {
        "Authorization": f"Bearer {token}",
        "x-api-key": DS_CLIENT_SECRET,
        "Accept": "application/json",
    }
    results = []
    page = 1
    while True:
        params = {"page": page, "perPage": 200, **extra_params}
        resp = requests.get(url, headers=headers, params=params, timeout=30)
        resp.raise_for_status()
        body = resp.json()["response"]
        resources = body.get("resources", [])
        results.extend(resources)
        meta = body.get("meta", {})
        if page >= meta.get("lastPage", 1):
            break
        page += 1
    log.info("  /%s → %d records", endpoint, len(results))
    return results


# ---------------------------------------------------------------------------
# Build report rows
# ---------------------------------------------------------------------------

def build_rows(token: str) -> list[dict]:
    rows = []

    # --- Patients lookup (all patients, not just those with ASM codes) ---
    log.info("Fetching patients …")
    raw_patients = ds_paginate(token, "patients")
    patients = {}  # id -> {name, asm_code, species}
    for p in raw_patients:
        name = p.get("name", "")
        patients[p["id"]] = {
            "name": name,
            "asm_code": extract_asm_code(name) or "",
            "species": p.get("species", {}).get("label", "") if isinstance(p.get("species"), dict) else p.get("species", ""),
        }

    # --- Invoice items ---
    log.info("Fetching invoice items …")
    invoice_items = ds_paginate(token, "invoice-items")
    for item in invoice_items:
        patient_id = (item.get("patient") or {}).get("id", "")
        patient = patients.get(patient_id, {})

        item_name = (item.get("name") or item.get("displayName") or "").strip()
        item_type_obj = item.get("itemType") or {}
        category = item_type_obj.get("label") or item_type_obj.get("type") or "Unknown"

        qty = item.get("quantity", "")
        uom = (item.get("itemUom") or {}).get("label", "")
        dosage = f"{qty} {uom}".strip() if qty else ""

        rows.append({
            "Source":       "Invoice Item",
            "Category":     category,
            "Item Name":    item_name,
            "Animal Name":  patient.get("name", "Unknown"),
            "Species":      patient.get("species", ""),
            "ASM Code":     patient.get("asm_code", ""),
            "Date":         fmt_date(item.get("date", "")),
            "Dosage / Qty": dosage,
            "Notes":        f"Invoice: {(item.get('invoice') or {}).get('label', '')}",
        })

    # --- Vaccination reminders (given only) ---
    log.info("Fetching vaccination reminders …")
    reminders = ds_paginate(token, "reminders")
    for r in reminders:
        item_obj = r.get("item") or {}
        item_type = (item_obj.get("type") or "").lower()
        if item_type != "vaccinations":
            continue  # only vaccination-type reminders for this report

        given_date = r.get("givenDate", "")
        if not given_date:
            continue  # not yet administered

        patient_id = (r.get("patient") or {}).get("id", "")
        patient = patients.get(patient_id, {})

        rows.append({
            "Source":       "Vaccination Reminder",
            "Category":     "Vaccinations",
            "Item Name":    item_obj.get("label", ""),
            "Animal Name":  patient.get("name", "Unknown"),
            "Species":      patient.get("species", ""),
            "ASM Code":     patient.get("asm_code", ""),
            "Date":         fmt_date(given_date),
            "Dosage / Qty": "",
            "Notes":        r.get("note", ""),
        })

    return rows


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    log.info("=== DaySmart Categories Report — %s ===", datetime.now(timezone.utc).isoformat())

    token = ds_get_token()
    rows = build_rows(token)

    if not rows:
        log.warning("No rows found — nothing to write.")
        return

    # Sort by category, then animal name
    rows.sort(key=lambda r: (r["Category"].lower(), r["Animal Name"].lower()))

    # Write CSV
    out_dir = Path(__file__).parent / "output"
    out_dir.mkdir(exist_ok=True)
    date_str = datetime.now().strftime("%Y-%m-%d")
    out_path = out_dir / f"daysmart_categories_{date_str}.csv"

    fieldnames = ["Source", "Category", "Item Name", "Animal Name", "Species", "ASM Code", "Date", "Dosage / Qty", "Notes"]
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    # Summary by category
    from collections import Counter
    counts = Counter(r["Category"] for r in rows)
    log.info("--- Category summary ---")
    for cat, count in sorted(counts.items(), key=lambda x: -x[1]):
        log.info("  %-40s %d rows", cat, count)
    log.info("Total rows: %d", len(rows))
    log.info("Output: %s", out_path)
    log.info("=== Report complete ===")


if __name__ == "__main__":
    main()

"""
DaySmart → ASM Medical Sync — Standalone Detail Report
--------------------------------------------------------
Re-derives the exact rows that daysmart_to_asm_medical_sync.py sends to ASM
(microchips, vaccinations, spay/neuter, medical treatments) and emails them
as an HTML table. Read-only — never calls ASM csv_import or deletes anything.

Note: the sync script itself now emails this same report automatically after
every run (see MEDICAL_SYNC_REPORT_TO in .env.asm_daysmart). Use this script
only for an ad-hoc/on-demand report between scheduled runs.

Email is sent via the Resend API (https://resend.com). Requires RESEND_API_KEY
(or FOURPAWS_RESEND_API_KEY) and FROM_EMAIL in .env.asm_daysmart.

Run:
  set -a && source .env.asm_daysmart && set +a
  python3 scripts/daysmart_to_asm_medical_sync_report.py --to someone@example.com
"""

from __future__ import annotations

import argparse
import logging
import sys

from daysmart_to_asm_medical_sync import (
    ds_get_token,
    ds_get_patients,
    asm_get_animal_names,
    build_microchip_rows,
    build_vaccination_rows,
    build_spayneuter_rows,
    build_medical_rows,
)
from medical_sync_report_lib import send_sync_report

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
)
log = logging.getLogger(__name__)


def main():
    parser = argparse.ArgumentParser(description="Email a detail report of the DaySmart → ASM medical sync.")
    parser.add_argument("--to", required=True, help="Recipient email address(es), comma-separated.")
    args = parser.parse_args()
    recipients = [addr.strip() for addr in args.to.split(",") if addr.strip()]

    log.info("=== Building medical sync detail report ===")

    token = ds_get_token()
    patients = ds_get_patients(token)
    if not patients:
        log.warning("No DaySmart patients have ASM codes yet — nothing to report.")
        return

    asm_names = asm_get_animal_names()

    chip_rows = build_microchip_rows(patients, asm_names)
    vax_rows = build_vaccination_rows(token, patients, asm_names)
    sn_rows = build_spayneuter_rows(token, patients, asm_names)
    med_rows = build_medical_rows(token, patients, asm_names)

    send_sync_report(chip_rows, vax_rows, sn_rows, med_rows, recipients)

    log.info("=== Report complete ===")


if __name__ == "__main__":
    main()

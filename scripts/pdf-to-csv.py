"""Converts the downloaded price list PDF to the CSV the price table is built from.

    python scripts/pdf-to-csv.py scripts/source/<file>.pdf

Needs pdfplumber. Expects columns in this order: serial number, drug code, generic name,
unit size, MRP and optionally therapeutic group. It stops rather than guess if the MRP
column does not look like money.
"""

import csv
import re
import sys
from pathlib import Path

import pdfplumber

TARGET = Path(__file__).resolve().parent / "source" / "janaushadhi-raw.csv"
MONEY = re.compile(r"^(?:₹|Rs\.?)?\s*[\d,]+(?:\.\d{1,2})?$")
HEADINGS = ("generic", "drug", "code", "unit", "mrp", "group", "s. no", "sr")


def read_rows(path):
    rows = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for raw in table:
                    cells = [" ".join((c or "").split()) for c in raw]
                    cells = [c for c in cells if c]
                    if len(cells) >= 3 and cells[0].isdigit() and cells[1].isdigit():
                        rows.append(cells[1:])
                    elif rows and len(cells) == 1 and not is_noise(cells[0]):
                        # A name that wrapped onto its own line.
                        rows[-1][1] += " " + cells[0]
    return rows


def is_noise(text):
    return text.isdigit() or text.lower().startswith(HEADINGS)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    rows = read_rows(sys.argv[1])
    if not rows:
        sys.exit("No table rows were found. The layout differs from what is expected.")
    priced = [r for r in rows if len(r) >= 4 and MONEY.match(r[3])]
    share = len(priced) / len(rows)
    print(f"{len(rows)} rows read, {len(priced)} with a price ({share:.1%}).")
    if share < 0.9:
        print("First rows as read:")
        for row in rows[:5]:
            print("  ", row)
        sys.exit("Fewer than 90 percent of rows have a price. Nothing was written.")
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    with TARGET.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["Drug Code", "Generic Name", "Unit Size", "MRP", "Group Name"])
        for row in priced:
            writer.writerow([row[0], row[1], row[2], row[3], row[4] if len(row) > 4 else ""])
    print(f"Wrote {TARGET}")


if __name__ == "__main__":
    main()

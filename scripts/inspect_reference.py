"""Dump the structure of the reference Excel workbooks.

Usage (from the repo root):  python scripts/inspect_reference.py
Needs openpyxl.  Findings are summarized in ARCHITECTURE.md ->
"Reference workbooks".
"""
import collections
import io
import re
import sys
from pathlib import Path

import openpyxl

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

REFERENCE = Path(__file__).resolve().parent.parent / "reference"


def find_header_row(ws):
    for row in ws.iter_rows(max_row=15):
        for cell in row:
            if isinstance(cell.value, str) and cell.value.strip().lower() == "date":
                return cell.row
    return None


def describe_sheet(ws, values):
    print(f"\n=== {ws.title!r}  dims={ws.dimensions}")
    header = find_header_row(ws)
    if header is None:
        for row in ws.iter_rows():
            cells = [f"{c.coordinate}={c.value!r}" for c in row if c.value is not None]
            if cells:
                print("   ", " | ".join(cells))
        return

    for row in ws.iter_rows(max_row=header - 1):
        cells = [f"{c.coordinate}={c.value!r}" for c in row if c.value is not None]
        if cells:
            print("  title:", " | ".join(cells))

    columns = {c.column_letter: str(c.value).strip() for c in ws[header] if c.value is not None}
    print(f"  header row {header}: {columns}")
    by_name = {name.lower(): letter for letter, name in columns.items()}

    def get(name, r):
        letter = by_name.get(name)
        return ws[f"{letter}{r}"].value if letter else None

    rows = blank_dates = 0
    rubriques = collections.Counter()
    formulas = collections.Counter()
    for r in range(header + 1, ws.max_row + 1):
        cells = [c.value for c in ws[r] if c.column_letter in columns]
        data = [v for v in cells if v is not None and not (isinstance(v, str) and v.startswith("="))]
        if not data:
            continue
        rows += 1
        if get("date", r) is None:
            blank_dates += 1
        rubrique = get("rubrique", r)
        if rubrique is not None and not str(rubrique).startswith("="):
            rubriques[repr(rubrique)] += 1
        for letter in columns:
            value = ws[f"{letter}{r}"].value
            if isinstance(value, str) and value.startswith("="):
                formulas[f"{columns[letter]}: {re.sub(r'[0-9]+', 'n', value)}"] += 1

    print(f"  data rows={rows}  rows with blank date={blank_dates}")
    print(f"  formula patterns: {dict(formulas.most_common(8))}")
    if rubriques:
        print(f"  rubriques: {dict(rubriques.most_common())}")

    outside = [
        f"{c.coordinate}={c.value!r}"
        for row in ws.iter_rows()
        for c in row
        if c.value is not None and c.column_letter not in columns and c.row != header
    ]
    if outside:
        print(f"  cells outside the header columns ({len(outside)}): {outside[:25]}")


def main():
    for path in sorted(REFERENCE.glob("*.xlsx")):
        print(f"\n########## {path.name}")
        wb = openpyxl.load_workbook(path)
        values = openpyxl.load_workbook(path, data_only=True)
        for ws in wb.worksheets:
            describe_sheet(ws, values[ws.title])


if __name__ == "__main__":
    main()

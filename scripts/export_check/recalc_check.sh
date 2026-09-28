#!/usr/bin/env bash
# The Excel export checked by another spreadsheet engine: LibreOffice Calc
# recomputes every formula of a copy whose stored values were removed, and
# each sheet must read exactly as the exported file (whose stored values are
# the app's own numbers). Also re-read with openpyxl when it is installed.
# Needs soffice (libreoffice-calc) and npm access; works in a temporary folder.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$here/../../app"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export HOME="$work/home"   # LibreOffice needs a writable profile
(cd "$work" && npm init -y >/dev/null && npm install --silent esbuild@0.25 >/dev/null)
NODE_PATH="$app/node_modules" "$work/node_modules/.bin/esbuild" "$here/recalc_run.ts" --bundle --platform=node --format=cjs \
  --external:better-sqlite3 --outfile="$work/run.cjs" --log-level=warning
(cd "$app" && NODE_PATH="$app/node_modules" node "$work/run.cjs" "$work")
csv='csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1'
for f in avec sans; do
  mkdir -p "$work/$f"
  soffice --headless --norestore --convert-to "$csv" --outdir "$work/$f" "$work/$f.xlsx" >/dev/null 2>&1
done
n=0
for sheet in "$work"/avec/*.csv; do
  name="$(basename "$sheet")"
  if ! diff -u "$sheet" "$work/sans/sans-${name#avec-}"; then
    echo "LibreOffice computes $name differently" >&2
    exit 1
  fi
  n=$((n + 1))
done
[ "$n" -gt 0 ] || { echo "LibreOffice produced no sheet" >&2; exit 1; }
echo "LibreOffice = app on $n sheets"
if [ -n "${PYTHON:-}" ] || python3 -c 'import openpyxl' 2>/dev/null; then
  "${PYTHON:-python3}" - "$work/avec.xlsx" <<'PY'
import sys, openpyxl
wb = openpyxl.load_workbook(sys.argv[1])
print("openpyxl reads", [ws.title for ws in wb.worksheets])
PY
fi

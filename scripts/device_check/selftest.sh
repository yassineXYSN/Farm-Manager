#!/usr/bin/env bash
# device_check.sh checked without a phone: selftest_run.ts writes what the
# commands would pull from the phone (the test farm of app/src/test-utils/
# fermeDeTest.ts, whose numbers are worked out by hand, left in WAL mode),
# then every command must pass on it and fail on a spoiled copy.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$here/../../app"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export TMPDIR="$work"   # device_check.sh keeps its esbuild there
mkdir -p "$work/esbuild"
(cd "$work/esbuild" && npm init -y >/dev/null && npm install --silent esbuild@0.25 >/dev/null)
NODE_PATH="$app/node_modules" "$work/esbuild/node_modules/.bin/esbuild" "$here/selftest_run.ts" --bundle --platform=node \
  --format=cjs --external:better-sqlite3 --outfile="$work/selftest.cjs" --log-level=warning
p="$work/phone"
(cd "$app" && NODE_PATH="$app/node_modules" node "$work/selftest.cjs" "$p")
check="$here/device_check.sh"

attendu() { # attendu <exit code> <label> <command…>
  local code=0 voulu="$1" label="$2"
  shift 2
  "$@" > "$work/out.txt" 2>&1 || code=$?
  if [ "$code" -ne "$voulu" ]; then
    cat "$work/out.txt"
    echo "FAIL: $label exited $code, expected $voulu" >&2
    exit 1
  fi
  echo "ok: $label — $(grep -c '✓' "$work/out.txt" || true) ✓, $(grep -c '✗' "$work/out.txt" || true) ✗"
  [ -z "${VERBOSE:-}" ] || cat "$work/out.txt"
}

attendu 0 'consolidate the pulled db + -wal' bash "$check" consolidate "$p/raw" "$p/ferme.db"
attendu 0 'compare a snapshot with itself' bash "$check" compare "$p/ferme.db" "$p/ferme.db"
attendu 1 'compare: a changed amount is found' bash "$check" compare "$p/ferme.db" "$p/apres-modif.db"
attendu 0 'stats: app functions = separate SQL' bash "$check" stats "$p/ferme.db" 2026-09-28
attendu 0 'backup: file = database, restored fresh and in place' bash "$check" backup "$p/ferme-backup-2026-09-28.json" "$p/ferme.db"
attendu 1 'backup: a changed row is found' bash "$check" backup "$p/backup-modifie.json" "$p/ferme.db"
attendu 0 'excel: file = database (+ LibreOffice)' bash "$check" excel "$p/caisses-2026-09-28.xlsx" "$p/ferme.db"
attendu 1 'excel: a changed Solde is found' bash "$check" excel "$p/excel-modifie.xlsx" "$p/ferme.db"
echo "device_check.sh: every check passes on the stand-in phone and fails on its spoiled copy"

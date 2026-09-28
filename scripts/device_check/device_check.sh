#!/usr/bin/env bash
# The on-device checks of Phases 6-9, computer side: copies of the phone's
# data pulled over USB (adb), compared with each other and with the app's own
# functions. Nothing is ever written to the phone; `snapshot` only closes the
# app first so that its database is not pulled half-written.
#
#   device_check.sh signature                   the installed app's signing certificate =
#                                               app/android/app/debug.keystore's (run before installing)
#   device_check.sh snapshot <dir>              pull the database (+ -wal, -shm) into
#                                               <dir>/ferme.db, list photos and backups
#   device_check.sh pull-backup <name> <file>   copy a file of the app's sauvegardes/ folder
#   device_check.sh pull-excel <name> <file>    copy a file of the app's cache/exports/ folder
#   device_check.sh consolidate <raw-dir> <out.db>  a database pulled by hand (+ -wal) → one file
#   device_check.sh compare <before.db> <after.db>
#   device_check.sh stats <db> [YYYY-MM-DD]     the Accueil / Statistiques numbers (today by default)
#   device_check.sh backup <backup.json> <db>   the backup file against the database, and restored
#   device_check.sh excel <file.xlsx> <db>      the Excel file against the database, then
#                                               recomputed by LibreOffice when soffice is there
#
# Pick the device with ANDROID_SERIAL (adb devices -l), e.g. the emulator for
# the fresh-install restore. Needs adb for snapshot/pull-*, npm access once
# (esbuild), and `npm ci` done in app/.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$here/../../app"
pkg=com.gestionferme.app
commande="${1:-}"
[ -n "$commande" ] || { sed -n '2,23p' "$0"; exit 2; }
shift

run_as() { adb exec-out run-as "$pkg" sh -c "$1"; }

runner() {
  local work="${TMPDIR:-/tmp}/device_check_esbuild"
  if [ ! -x "$work/node_modules/.bin/esbuild" ]; then
    mkdir -p "$work"
    (cd "$work" && npm init -y >/dev/null && npm install --silent esbuild@0.25 >/dev/null)
  fi
  NODE_PATH="$app/node_modules" "$work/node_modules/.bin/esbuild" "$here/device_run.ts" --bundle --platform=node \
    --format=cjs --external:better-sqlite3 --outfile="$work/run.cjs" --log-level=warning
  (cd "$app" && NODE_PATH="$app/node_modules" node "$work/run.cjs" "$@")
}

case "$commande" in
  signature)
    # A build signed with another key cannot replace the installed app: Android
    # refuses the update, and the only way past it (uninstalling) deletes his data.
    work="$(mktemp -d)"
    trap 'rm -rf "$work"' EXIT
    apk="$(adb shell pm path "$pkg" | head -1 | sed 's/^package://' | tr -d '\r')"
    [ -n "$apk" ] || { echo "$pkg is not installed on this device"; exit 1; }
    adb pull "$apk" "$work/installed.apk" >/dev/null
    apksigner="$(ls "${ANDROID_HOME:-$HOME/Android/Sdk}"/build-tools/*/apksigner 2>/dev/null | tail -1 || true)"
    if [ -n "$apksigner" ]; then
      installe="$("$apksigner" verify --print-certs "$work/installed.apk" | grep -m1 'SHA-256 digest' | awk '{print $NF}' | tr -d ':' | tr 'a-f' 'A-F')"
    else
      installe="$(keytool -printcert -jarfile "$work/installed.apk" | grep -m1 'SHA256:' | awk '{print $2}' | tr -d ':')"
    fi
    keystore="$app/android/app/debug.keystore"
    [ -f "$keystore" ] || { echo "No $keystore yet: run 'npm run prebuild -- --clean' in app/ first"; exit 1; }
    local_="$(keytool -list -v -keystore "$keystore" -storepass android 2>/dev/null | grep -m1 'SHA256:' | awk '{print $2}' | tr -d ':')"
    echo "installed: ${installe:-?}"
    echo "local:     ${local_:-?}"
    if [ -n "$installe" ] && [ "$installe" = "$local_" ]; then
      echo "  ✓ same key: the new build installs over the old one, data kept"
    else
      echo "  ✗ different or unreadable key: do NOT install, and never uninstall the app on his phone"
      exit 1
    fi
    ;;
  snapshot)
    dir="${1:?snapshot <dir>}"
    mkdir -p "$dir/raw"
    adb shell am force-stop "$pkg"
    for f in gestion-ferme.db gestion-ferme.db-wal gestion-ferme.db-shm; do
      run_as "cat files/SQLite/$f 2>/dev/null" > "$dir/raw/$f" || true
      [ -s "$dir/raw/$f" ] || rm -f "$dir/raw/$f"
    done
    [ -f "$dir/raw/gestion-ferme.db" ] || { echo "No database pulled: is the phone connected, the app a debug build?" >&2; exit 1; }
    run_as 'ls -l files/photos 2>/dev/null' > "$dir/photos.txt" || true
    run_as 'ls -l files/sauvegardes 2>/dev/null' > "$dir/sauvegardes.txt" || true
    run_as 'ls -l cache/exports 2>/dev/null' > "$dir/exports.txt" || true
    rm -f "$dir/ferme.db"
    runner consolidate "$(cd "$dir/raw" && pwd)" "$(cd "$dir" && pwd)/ferme.db"
    echo "photos: $(grep -c . "$dir/photos.txt" || true) line(s) in $dir/photos.txt; backups: $dir/sauvegardes.txt; Excel: $dir/exports.txt"
    ;;
  pull-backup)
    run_as "cat 'files/sauvegardes/${1:?pull-backup <name> <file>}'" > "${2:?}"
    echo "$2: $(wc -c < "$2") bytes"
    ;;
  pull-excel)
    run_as "cat 'cache/exports/${1:?pull-excel <name> <file>}'" > "${2:?}"
    echo "$2: $(wc -c < "$2") bytes"
    ;;
  consolidate)
    rm -f "${2:?consolidate <raw-dir> <out.db>}"
    runner consolidate "$(cd "$1" && pwd)" "$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
    ;;
  compare | stats | backup)
    runner "$commande" "$@"
    ;;
  excel)
    fichier="${1:?excel <file.xlsx> <db>}"
    db="${2:?excel <file.xlsx> <db>}"
    work="$(mktemp -d)"
    trap 'rm -rf "$work"' EXIT
    status=0
    runner excel "$(cd "$(dirname "$fichier")" && pwd)/$(basename "$fichier")" "$(cd "$(dirname "$db")" && pwd)/$(basename "$db")" "$work" || status=$?
    if command -v soffice >/dev/null; then
      export HOME="$work/home"   # LibreOffice needs a writable profile
      csv='csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1'
      for f in avec sans; do
        mkdir -p "$work/$f"
        soffice --headless --norestore --convert-to "$csv" --outdir "$work/$f" "$work/$f.xlsx" >/dev/null 2>&1
      done
      n=0
      for sheet in "$work"/avec/*.csv; do
        [ -e "$sheet" ] || { echo "  ✗ LibreOffice produced no sheet (is libreoffice-calc installed?)"; status=1; break; }
        name="$(basename "$sheet")"
        if ! diff -q "$sheet" "$work/sans/sans-${name#avec-}" >/dev/null; then
          echo "  ✗ LibreOffice computes $name differently from the values stored by the app"
          diff "$sheet" "$work/sans/sans-${name#avec-}" | head -10
          status=1
        fi
        n=$((n + 1))
      done
      [ "$n" -gt 0 ] && [ "$status" -eq 0 ] && echo "  ✓ LibreOffice recomputes every formula of the $n sheet(s) to the app's values"
    else
      echo "  (soffice not found: LibreOffice recalculation skipped)"
    fi
    exit "$status"
    ;;
  *)
    echo "unknown command $commande" >&2
    exit 2
    ;;
esac

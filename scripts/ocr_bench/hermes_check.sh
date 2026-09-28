#!/usr/bin/env bash
# The OCR extraction under a real Hermes VM, compared with Node: the phone
# runs Hermes, Jest runs Node, and the rules lean on regular expressions.
# hermes-engine-cli 0.12 is older than the app's Hermes: what runs there
# runs on the phone. Needs npm access; works in a temporary folder.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
(cd "$work" && npm init -y >/dev/null && npm install --silent hermes-engine-cli@0.12.0 esbuild@0.25 >/dev/null)
"$work/node_modules/.bin/esbuild" "$here/hermes_run.ts" --bundle --format=iife --target=es2017 \
  --outfile="$work/run.js" --log-level=warning
node -e "globalThis.print = console.log; require('$work/run.js')" > "$work/node.txt"
"$work/node_modules/hermes-engine-cli/linux64-bin/hermes" "$work/run.js" > "$work/hermes.txt"
if diff -u "$work/node.txt" "$work/hermes.txt"; then
  echo "Hermes = Node ($(wc -l < "$work/node.txt") results)"
else
  echo "Hermes and Node differ" >&2
  exit 1
fi

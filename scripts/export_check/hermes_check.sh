#!/usr/bin/env bash
# The backup JSON and the Excel writer under a real Hermes VM, compared with
# Node: the phone runs Hermes, Jest runs Node. hermes-engine-cli 0.12 is
# older than the app's Hermes: what runs there runs on the phone. Needs npm
# access; works in a temporary folder.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$here/../../app"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
(cd "$work" && npm init -y >/dev/null && npm install --silent hermes-engine-cli@0.12.0 esbuild@0.25 >/dev/null)
NODE_PATH="$app/node_modules" "$work/node_modules/.bin/esbuild" "$here/hermes_run.ts" --bundle --format=iife --target=es2017 \
  --outfile="$work/run.js" --log-level=warning
# As Metro does for the phone (React Native's Babel preset): classes and async
# functions lowered, which this older Hermes cannot parse otherwise.
node -e "
  const babel = require('$app/node_modules/@babel/core');
  const fs = require('fs');
  const { code } = babel.transformSync(fs.readFileSync('$work/run.js', 'utf8'), {
    babelrc: false,
    configFile: false,
    plugins: ['$app/node_modules/@babel/plugin-transform-classes', '$app/node_modules/@babel/plugin-transform-async-to-generator'],
  });
  fs.writeFileSync('$work/run.hermes.js', code);
"
node -e "globalThis.print = console.log; require('$work/run.js')" > "$work/node.txt"
"$work/node_modules/hermes-engine-cli/linux64-bin/hermes" "$work/run.hermes.js" > "$work/hermes.txt"
if diff -u "$work/node.txt" "$work/hermes.txt"; then
  echo "Hermes = Node ($(wc -l < "$work/node.txt") results)"
else
  echo "Hermes and Node differ" >&2
  exit 1
fi

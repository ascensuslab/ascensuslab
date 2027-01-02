#!/bin/bash
# Double-click to open the Ascensus Lab editor (pictures stay on this computer). Close this window to stop it.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is needed once: install it from https://nodejs.org (the LTS one), then double-click this again."
  read -r -p "Press Return to close"
  exit 1
fi
node edit.mjs serve --open

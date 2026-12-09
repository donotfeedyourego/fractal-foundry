#!/usr/bin/env bash
# Builds the real app and the demo for a GitHub Pages sub-folder.
# Usage: scripts/build-pages.sh <site-base> <output-dir>
#   e.g. scripts/build-pages.sh /fractal-foundry dist-pages
# Produces <output-dir>/contractor/ (Prosperous Initiative Minds' own system), <output-dir>/contractor-pro/
# (the full app as a product anyone can sign up to) and <output-dir>/contractor-lite/ (Lite).
# EDITIONS="contractor contractor-lite contractor-demo" also builds the demo.
set -euo pipefail
SITE_BASE="${1%/}"
OUT_DIR="$2"
mkdir -p "$OUT_DIR"
for edition in ${EDITIONS:-contractor contractor-pro contractor-lite}; do
  demo=0; [ "$edition" = contractor-demo ] && demo=1
  rm -rf out .next
  lite=; [ "$edition" = contractor-lite ] && lite=lite
  client=; [ "$edition" = contractor ] && client=pim
  NEXT_PUBLIC_BASE_PATH="$SITE_BASE/$edition" NEXT_PUBLIC_DEMO=$demo NEXT_PUBLIC_EDITION=$lite NEXT_PUBLIC_CLIENT=$client npm run build >/dev/null
  rm -rf "$OUT_DIR/$edition"
  cp -r out "$OUT_DIR/$edition"
  echo "built $edition -> $OUT_DIR/$edition"
done

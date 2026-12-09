#!/usr/bin/env bash
# Builds the real app and the demo for a GitHub Pages sub-folder.
# Usage: scripts/build-pages.sh <site-base> <output-dir>
#   e.g. scripts/build-pages.sh /fractal-foundry dist-pages
# Produces <output-dir>/contractor/ (real app) and <output-dir>/contractor-demo/ (demo).
set -euo pipefail
SITE_BASE="${1%/}"
OUT_DIR="$2"
mkdir -p "$OUT_DIR"
for edition in contractor contractor-demo; do
  demo=0; [ "$edition" = contractor-demo ] && demo=1
  rm -rf out .next
  NEXT_PUBLIC_BASE_PATH="$SITE_BASE/$edition" NEXT_PUBLIC_DEMO=$demo npm run build >/dev/null
  rm -rf "$OUT_DIR/$edition"
  cp -r out "$OUT_DIR/$edition"
  echo "built $edition -> $OUT_DIR/$edition"
done

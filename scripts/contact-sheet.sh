#!/usr/bin/env bash
set -euo pipefail

INPUT_DIR="${1:-assets/potatoes}"
OUTPUT_FILE="${2:-tmp/contact-sheet.webp}"
COLS="${COLS:-6}"
THUMB_SIZE="${THUMB_SIZE:-220}"
LABEL_HEIGHT="${LABEL_HEIGHT:-32}"

if command -v magick >/dev/null 2>&1; then
  IM_CMD=(magick)
  MONTAGE_CMD=(magick montage)
elif command -v montage >/dev/null 2>&1 && command -v convert >/dev/null 2>&1; then
  IM_CMD=(convert)
  MONTAGE_CMD=(montage)
else
  echo "ImageMagick (magick/montage) nicht gefunden. Installation in WSL2: sudo apt update && sudo apt install -y imagemagick" >&2
  exit 1
fi

shopt -s nullglob
files=("$INPUT_DIR"/*.webp)
if [ "${#files[@]}" -eq 0 ]; then
  echo "Keine .webp-Dateien in $INPUT_DIR gefunden." >&2
  exit 1
fi

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

mkdir -p "$(dirname "$OUTPUT_FILE")"

tiles=()
idx=0
for f in "${files[@]}"; do
  base="$(basename "$f" .webp)"
  tile_path="$WORK_DIR/$(printf '%04d_%s.png' "$idx" "$base")"
  idx=$((idx + 1))

  "${IM_CMD[@]}" "$f" \
    -resize "${THUMB_SIZE}x${THUMB_SIZE}!" \
    -background '#16181d' \
    -fill '#f3f4f6' \
    -gravity South \
    -splice "0x${LABEL_HEIGHT}" \
    -annotate "+0+8" "$base" \
    "$tile_path"

  tiles+=("$tile_path")
done

"${MONTAGE_CMD[@]}" \
  "${tiles[@]}" \
  -geometry "+6+6" \
  -tile "${COLS}x" \
  -background '#16181d' \
  -quality 85 \
  "$OUTPUT_FILE"

echo "Kontaktblatt erstellt: $OUTPUT_FILE (${#files[@]} Bilder, ${COLS} Spalten)"

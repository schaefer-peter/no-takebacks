#!/usr/bin/env bash
# Bild-Pipeline für NoTakebacks:
# - liest Bilder aus tmp/raw-images/ (oder --input)
# - schneidet zentriert quadratisch auf 400x400 px zu
# - schreibt optimierte WebP-Dateien nach assets/<category>/ (Standard: potatoes)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." >/dev/null 2>&1 && pwd)"

INPUT_DIR="$ROOT_DIR/tmp/raw-images"
CATEGORY="potatoes"
OUTPUT_BASE="$ROOT_DIR/assets"
QUALITY=80
MAX_KB=80
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: scripts/optimize-images.sh [OPTIONEN]

Schneidet Bilder zentriert auf 400x400 px zu und erzeugt optimierte
WebP-Dateien in assets/<category>/.

Optionen:
  -i, --input DIR       Eingabeordner (Standard: tmp/raw-images)
  -c, --category SLUG   Zielkategorie unter assets/ (Standard: potatoes)
  -o, --output-dir DIR  Basis-Ausgabeordner (Standard: assets)
      --quality N       WebP-Qualität 1-100 (Standard: 80)
      --max-kb N        Zielgröße pro Bild in KB (Standard: 80)
      --dry-run         Nur Umbenennung/Vorschau anzeigen, nichts schreiben
  -h, --help            Diese Hilfe anzeigen

Beispiele:
  scripts/optimize-images.sh --dry-run
  scripts/optimize-images.sh
  scripts/optimize-images.sh --input tmp/raw-images --category potatoes
EOF
}

slugify() {
  local value="$1"
  value="$(printf '%s' "$value" | sed \
    -e 's/Ä/Ae/g' -e 's/Ö/Oe/g' -e 's/Ü/Ue/g' \
    -e 's/ä/ae/g' -e 's/ö/oe/g' -e 's/ü/ue/g' \
    -e 's/ß/ss/g')"
  printf '%s' "$value" \
    | LC_ALL=C tr '[:upper:]' '[:lower:]' \
    | LC_ALL=C sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//'
}

is_positive_integer() {
  case "$1" in
    ''|*[!0-9]*) return 1 ;;
  esac
  [ "$1" -gt 0 ]
}

show_install_help() {
  cat >&2 <<'EOF'
Fehlende Abhängigkeit: Es wird mindestens eines dieser Werkzeuge mit WebP-Unterstützung benötigt:
  - ImageMagick (magick oder convert)   [empfohlen]
  - ffmpeg (mit libwebp-Encoder)
  - cwebp (Paket webp), zusätzlich wird ein Werkzeug zum Auslesen der
    Bildgröße benötigt (ImageMagick, ffprobe oder file)

Installation unter Ubuntu / WSL2:
  sudo apt update
  sudo apt install -y imagemagick
  # oder:
  sudo apt install -y ffmpeg
  # oder:
  sudo apt install -y webp file

Installation unter macOS (Homebrew):
  brew install imagemagick
  # oder:
  brew install ffmpeg
  # oder:
  brew install webp
EOF
}

# --- Argumente einlesen -----------------------------------------------------

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -i|--input)
      if [ $# -lt 2 ]; then
        echo "Fehler: --input benötigt einen Ordner." >&2
        exit 2
      fi
      INPUT_DIR="$2"
      shift 2
      ;;
    --input=*)
      INPUT_DIR="${1#*=}"
      shift
      ;;
    -c|--category)
      if [ $# -lt 2 ]; then
        echo "Fehler: --category benötigt einen Slug." >&2
        exit 2
      fi
      CATEGORY="$2"
      shift 2
      ;;
    --category=*)
      CATEGORY="${1#*=}"
      shift
      ;;
    -o|--output-dir)
      if [ $# -lt 2 ]; then
        echo "Fehler: --output-dir benötigt einen Ordner." >&2
        exit 2
      fi
      OUTPUT_BASE="$2"
      shift 2
      ;;
    --output-dir=*)
      OUTPUT_BASE="${1#*=}"
      shift
      ;;
    --quality)
      if [ $# -lt 2 ]; then
        echo "Fehler: --quality benötigt eine Zahl zwischen 1 und 100." >&2
        exit 2
      fi
      QUALITY="$2"
      shift 2
      ;;
    --quality=*)
      QUALITY="${1#*=}"
      shift
      ;;
    --max-kb)
      if [ $# -lt 2 ]; then
        echo "Fehler: --max-kb benötigt eine positive Zahl." >&2
        exit 2
      fi
      MAX_KB="$2"
      shift 2
      ;;
    --max-kb=*)
      MAX_KB="${1#*=}"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Fehler: Unbekannte Option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if ! is_positive_integer "$QUALITY" || [ "$QUALITY" -lt 1 ] || [ "$QUALITY" -gt 100 ]; then
  echo "Fehler: --quality muss eine ganze Zahl zwischen 1 und 100 sein." >&2
  exit 2
fi

if ! is_positive_integer "$MAX_KB"; then
  echo "Fehler: --max-kb muss eine positive ganze Zahl sein." >&2
  exit 2
fi

CATEGORY="$(slugify "$CATEGORY")"
if [ -z "$CATEGORY" ]; then
  echo "Fehler: --category ergibt keinen gültigen Slug." >&2
  exit 2
fi

# --- Werkzeuge erkennen -----------------------------------------------------

MAGICK_CMD=""
if command -v magick >/dev/null 2>&1; then
  MAGICK_CMD="magick"
elif command -v convert >/dev/null 2>&1; then
  MAGICK_CMD="convert"
fi

FFMPEG_CMD=""
if command -v ffmpeg >/dev/null 2>&1; then
  FFMPEG_CMD="ffmpeg"
fi

CWEBP_CMD=""
if command -v cwebp >/dev/null 2>&1; then
  CWEBP_CMD="cwebp"
fi

imagemagick_has_webp() {
  [ -n "$MAGICK_CMD" ] || return 1
  "$MAGICK_CMD" -list format 2>/dev/null | grep -i 'webp' >/dev/null 2>&1
}

ffmpeg_has_webp() {
  [ -n "$FFMPEG_CMD" ] || return 1
  "$FFMPEG_CMD" -hide_banner -encoders 2>/dev/null | grep -i 'libwebp' >/dev/null 2>&1
}

BACKEND=""
BACKEND_LABEL=""
if imagemagick_has_webp; then
  BACKEND="imagemagick"
  BACKEND_LABEL="ImageMagick ($MAGICK_CMD)"
elif ffmpeg_has_webp; then
  BACKEND="ffmpeg"
  BACKEND_LABEL="ffmpeg (libwebp)"
elif [ -n "$CWEBP_CMD" ]; then
  BACKEND="cwebp"
  BACKEND_LABEL="cwebp"
fi

if [ -z "$BACKEND" ]; then
  show_install_help
  exit 1
fi

if [ ! -d "$INPUT_DIR" ]; then
  echo "Fehler: Eingabeordner nicht gefunden: $INPUT_DIR" >&2
  echo "Lege die Quelldateien dort ab oder nutze --input <ordner>." >&2
  exit 1
fi

OUT_DIR="$OUTPUT_BASE/$CATEGORY"
MAX_BYTES=$((MAX_KB * 1024))

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/optimize-images.XXXXXX")"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM HUP

USED_SLUGS_FILE="$TMP_DIR/used-slugs.txt"
TMP_OUT="$TMP_DIR/out.webp"
: > "$USED_SLUGS_FILE"

# --- Bildgröße für den cwebp-Fallback ermitteln -----------------------------

get_image_dimensions() {
  local file="$1"
  local dims=""

  if [ -z "$dims" ] && command -v magick >/dev/null 2>&1; then
    dims="$(magick identify -format '%w %h' "$file" 2>/dev/null | sed -n '1p' || true)"
  fi
  if [ -z "$dims" ] && command -v identify >/dev/null 2>&1; then
    dims="$(identify -format '%w %h' "$file" 2>/dev/null | sed -n '1p' || true)"
  fi
  if [ -z "$dims" ] && command -v ffprobe >/dev/null 2>&1; then
    dims="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height \
      -of csv=p=0:s=x "$file" 2>/dev/null | sed -n '1p' || true)"
  fi
  if [ -z "$dims" ] && command -v file >/dev/null 2>&1; then
    dims="$(LC_ALL=C file -b -- "$file" 2>/dev/null \
      | grep -oE '[0-9]+ ?x ?[0-9]+' | tail -n 1 \
      | sed -E 's/[[:space:]]*x[[:space:]]*/ /' || true)"
  fi

  if [ -z "$dims" ]; then
    return 1
  fi

  dims="$(printf '%s' "$dims" | tr ',x' '  ' | tr -s ' ' | sed -E 's/^ +//; s/ +$//')"
  printf '%s\n' "$dims"
}

# --- Kodierung --------------------------------------------------------------

encode_image() {
  local src="$1"
  local q="$2"
  local out="$3"

  case "$BACKEND" in
    imagemagick)
      "$MAGICK_CMD" "$src" \
        -auto-orient \
        -resize '400x400^' \
        -gravity center \
        -extent 400x400 \
        -strip \
        -quality "$q" \
        -define webp:method=6 \
        "$out"
      ;;
    ffmpeg)
      "$FFMPEG_CMD" -hide_banner -loglevel error -y -i "$src" \
        -vf "scale=400:400:force_original_aspect_ratio=increase:flags=lanczos,crop=400:400,setsar=1" \
        -frames:v 1 -map_metadata -1 -an \
        -c:v libwebp -quality "$q" -compression_level 6 \
        "$out"
      ;;
    cwebp)
      local dims w h side x y
      dims="$(get_image_dimensions "$src")" || return 1
      w="${dims%% *}"
      h="${dims##* }"
      case "$w:$h" in
        *[!0-9:]*|:*|*:|0:*|*:0)
          return 1
          ;;
      esac
      if [ "$w" -lt "$h" ]; then
        side="$w"
      else
        side="$h"
      fi
      x=$(( (w - side) / 2 ))
      y=$(( (h - side) / 2 ))
      "$CWEBP_CMD" -quiet -q "$q" -m 6 -metadata none \
        -crop "$x" "$y" "$side" "$side" \
        -resize 400 400 \
        -o "$out" "$src"
      ;;
    *)
      return 1
      ;;
  esac
}

# --- Hauptschleife ----------------------------------------------------------

FILE_COUNT=0
PROCESSED=0
FAILED=0
OUT_DIR_READY=0

if [ "$DRY_RUN" -eq 1 ]; then
  echo "Dry-Run – Encoder: $BACKEND_LABEL"
  echo "Eingabe: $INPUT_DIR"
  echo "Ziel:    $OUT_DIR"
else
  echo "Encoder: $BACKEND_LABEL"
  echo "Eingabe: $INPUT_DIR"
  echo "Ziel:    $OUT_DIR"
fi

while IFS= read -r -d '' file; do
  filename="${file##*/}"

  case "$filename" in
    *.*) ;;
    *) continue ;;
  esac

  ext="${filename##*.}"
  ext_lc="$(printf '%s' "$ext" | tr '[:upper:]' '[:lower:]')"
  case "$ext_lc" in
    jpg|jpeg|png|webp|bmp|tif|tiff|gif) ;;
    *) continue ;;
  esac

  FILE_COUNT=$((FILE_COUNT + 1))

  stem="${filename%.*}"
  base_slug="$(slugify "$stem")"
  if [ -z "$base_slug" ]; then
    base_slug="image"
  fi

  slug="$base_slug"
  suffix=2
  while grep -Fxq -- "$slug" "$USED_SLUGS_FILE" 2>/dev/null; do
    slug="${base_slug}-${suffix}"
    suffix=$((suffix + 1))
  done
  printf '%s\n' "$slug" >> "$USED_SLUGS_FILE"

  out_path="$OUT_DIR/${slug}.webp"
  display_src="${file#"$ROOT_DIR"/}"
  display_out="${out_path#"$ROOT_DIR"/}"

  if [ "$DRY_RUN" -eq 1 ]; then
    printf '[dry-run] %s -> %s\n' "$display_src" "$display_out"
    continue
  fi

  if [ "$OUT_DIR_READY" -eq 0 ]; then
    mkdir -p "$OUT_DIR"
    OUT_DIR_READY=1
  fi

  rm -f "$TMP_OUT"
  q="$QUALITY"
  encoded=0
  size=0

  while :; do
    if ! encode_image "$file" "$q" "$TMP_OUT"; then
      echo "Fehler: Konnte $display_src nicht verarbeiten." >&2
      FAILED=$((FAILED + 1))
      break
    fi

    size="$(wc -c < "$TMP_OUT" | tr -d '[:space:]')"

    if [ "$size" -le "$MAX_BYTES" ] || [ "$q" -le 30 ]; then
      encoded=1
      break
    fi

    if [ "$q" -le 35 ]; then
      q=30
    else
      q=$((q - 5))
    fi
  done

  if [ "$encoded" -ne 1 ]; then
    continue
  fi

  if [ "$size" -gt "$MAX_BYTES" ]; then
    echo "Warnung: $display_out ist ${size} Bytes groß (Ziel: unter ${MAX_KB} KB, Qualität ${q})." >&2
  fi

  if ! mv -f "$TMP_OUT" "$out_path"; then
    echo "Fehler: Konnte $display_out nicht schreiben." >&2
    FAILED=$((FAILED + 1))
    continue
  fi

  PROCESSED=$((PROCESSED + 1))
  printf 'OK  %s -> %s (%s Bytes, q=%s)\n' \
    "$display_src" "$display_out" "$size" "$q"
done < <(find "$INPUT_DIR" -maxdepth 1 -type f -print0)

if [ "$FILE_COUNT" -eq 0 ]; then
  echo "Keine unterstützten Bilddateien in $INPUT_DIR gefunden."
  echo "Unterstützte Formate: jpg, jpeg, png, webp, bmp, tif, tiff, gif"
  exit 0
fi

if [ "$DRY_RUN" -eq 1 ]; then
  echo "Dry-Run abgeschlossen: $FILE_COUNT Datei(en) würden nach ${OUT_DIR#"$ROOT_DIR"/} geschrieben. Keine Dateien geändert."
  exit 0
fi

echo "Fertig: $PROCESSED Datei(en) nach ${OUT_DIR#"$ROOT_DIR"/} geschrieben, $FAILED Fehler."

if [ "$FAILED" -gt 0 ]; then
  exit 1
fi

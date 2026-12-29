# Image Sources

All potato card illustrations in `assets/potatoes/*.webp` were generated via OpenRouter as consistent flat-vector game icons on a warm cream background (`#FAF3E0`) with dark-brown outlines (`#2B2118`) and terracotta/mustard accents (`#D97724`, `#E09F3E`), without embedded text or watermarks.

- **Generator model:** `meta/muse-image-2` via OpenRouter `/api/v1/images`
- **Batch script:** `scripts/generate-all-cards.mjs` (reads `data/potatoes.json`, writes raw PNGs to `tmp/raw-images/<id>.png`)
- **Optimization & review:** `400x400` WebP export into `assets/potatoes/<id>.webp`, visually verified via contact sheet
- **Date:** 2026-12-29
# NoTakebacks

Blind-Draft-Ranking als statische Web-App – ohne Framework, ohne Build-Step.

## Idee

Eine Kategorie (Start: **Kartoffelgerichte**, später weitere) wird als feste Auswahl von Gerichten gezeigt – nur Bild und Name. Statt Noten oder Punkten wird per Blind-Draft eine eindeutige Rangfolge von 1 bis 10 gelegt: Jeder Rang wird genau einmal vergeben, nichts wird überschrieben. Am Ende gibt es die finale Rangfolge als PNG-Export.

## Status

- [x] Projekt-Setup und [SPEC.md](SPEC.md) für v1
- [x] Umsetzung v1 (siehe SPEC.md)

## Technik

Reines HTML, CSS und JavaScript – kein npm, kein Bundler, keine Abhängigkeiten. Die App wird unverändert über GitHub Pages ausgeliefert:

- `index.html`
- `style.css`
- `app.js`
- `data/categories/manifest.json`
- `data/potatoes.json` sowie weitere Kategorien unter `data/categories/`
- `assets/potatoes/` (Ablage der lokalen WebP-Bilder, siehe [`assets/potatoes/README.md`](assets/potatoes/README.md)) und `assets/<assetDir>/`

## Lokal starten

Die App braucht einen HTTP-Server (kein `file://`), zum Beispiel:

```bash
python3 -m http.server 8000
```

Danach `http://localhost:8000/` öffnen. Fehlende Gerichtbilder werden automatisch durch einen Platzhalter ersetzt.

## Bilder abrufen (Hybrid-Workflow)

Fehlende Gerichtbilder werden über die Wikimedia-Commons-API gesucht, nach
`tmp/raw-images/<id>.<ext>` geladen und in `tmp/image-manifest.json`
(Quelle, Lizenz, Autor*in) protokolliert. Suchbegriffe lassen sich optional in
`scripts/image-queries.json` pro ID überschreiben. Vorhandene
`assets/potatoes/<id>.webp` werden übersprungen.

```bash
# 1. Suchtreffer, Bild-URL und Lizenz prüfen (nichts schreiben)
node scripts/fetch-images.mjs --dry-run

# 2. Fehlende Rohbilder herunterladen (optional --limit=3, --only=id1,id2, --force)
node scripts/fetch-images.mjs

# 3. Rohbilder zuschneiden und als WebP nach assets/potatoes/ schreiben
./scripts/optimize-images.sh
```

Die Quellen-Tabelle in [`docs/image-sources.md`](docs/image-sources.md) wird
anschließend aus dem Manifest ergänzt.

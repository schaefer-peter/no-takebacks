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
- `data/potatoes.json`
- `assets/potatoes/` (Ablage der lokalen WebP-Bilder, siehe [`assets/potatoes/README.md`](assets/potatoes/README.md))

## Lokal starten

Die App braucht einen HTTP-Server (kein `file://`), zum Beispiel:

```bash
python3 -m http.server 8000
```

Danach `http://localhost:8000/` öffnen. Fehlende Gerichtbilder werden automatisch durch einen Platzhalter ersetzt.

# Bildquellen – Vorlage

Diese Vorlage dient zum Festhalten von Bildquelle, Autor*in und Lizenz für alle
Gerichte-Bilder. Bitte jede Zeile ausfüllen, bevor ein Bild in
`assets/<category>/` übernommen wird.

## Hinweise zu den Quellen

- **Unsplash** – Unsplash License: kostenlose Nutzung, Namensnennung nicht
  vorgeschrieben, aber Autor*in und Original-URL trotzdem dokumentieren.
- **Pexels** – Pexels License: kostenlose Nutzung, Namensnennung nicht
  vorgeschrieben, aber Autor*in und Original-URL trotzdem dokumentieren.
- **Wikimedia Commons** – unterschiedliche Lizenzen (z. B. CC0, CC BY,
  CC BY-SA). Autor*in, exakte Lizenz und Lizenz-URL immer übernehmen; bei
  CC BY / CC BY-SA ist die Namensnennung Pflicht. Bearbeitete Fassungen
  (z. B. zentrierter Zuschnitt, 400×400 px, WebP) als Bearbeitung vermerken.

Bilder werden mit `scripts/optimize-images.sh` aus `tmp/raw-images/` erzeugt
(zentriert quadratisch auf 400×400 px zugeschnitten, WebP, Qualität ~80,
Ziel unter ~80 KB).

## Quellen-Tabelle

| # | Gericht / Eintrag | Ziel-Datei (Slug) | Quelle (Plattform) | Original-URL | Autor*in / Fotograf*in | Lizenz | Lizenz-URL | Bearbeitung | Geprüft am |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Pommes Frites | `assets/potatoes/pommes-frites.webp` |  |  |  |  |  | zentriert zugeschnitten, 400×400 px, WebP |  |
| 2 | Salzkartoffeln („normale Kartoffeln“) | `assets/potatoes/salzkartoffeln.webp` |  |  |  |  |  | zentriert zugeschnitten, 400×400 px, WebP |  |
| 3 | Bratkartoffeln | `assets/potatoes/bratkartoffeln.webp` |  |  |  |  |  | zentriert zugeschnitten, 400×400 px, WebP |  |
| 4 | Pellkartoffeln | `assets/potatoes/pellkartoffeln.webp` |  |  |  |  |  | zentriert zugeschnitten, 400×400 px, WebP |  |
| 5 | Kartoffelpüree | `assets/potatoes/kartoffelpueree.webp` |  |  |  |  |  | zentriert zugeschnitten, 400×400 px, WebP |  |
| 6 | Kartoffelchips | `assets/potatoes/kartoffelchips.webp` |  |  |  |  |  | zentriert zugeschnitten, 400×400 px, WebP |  |
| 7 | Süßkartoffeln | `assets/potatoes/suesskartoffeln.webp` |  |  |  |  |  | zentriert zugeschnitten, 400×400 px, WebP |  |
| 8 | Kartoffelgratin | `assets/potatoes/kartoffelgratin.webp` |  |  |  |  |  | zentriert zugeschnitten, 400×400 px, WebP |  |
| 9 | Gnocchi | `assets/potatoes/gnocchi.webp` |  |  |  |  |  | zentriert zugeschnitten, 400×400 px, WebP |  |
| 10 | Smiley-Pommes | `assets/potatoes/smiley-pommes.webp` |  |  |  |  |  | zentriert zugeschnitten, 400×400 px, WebP |  |

> Hinweis: Die Ziel-Slugs müssen mit den `id`-Werten in
> `data/potatoes.json` übereinstimmen; ggf. Spalte anpassen.

## Start-Checkliste (Florian-Wirtz-Clip)

Orientierung: DFB-TikTok-Clip von März 2024, in dem Florian Wirtz zehn
Kartoffelgerichte/-produkte rankt (u. a.
<https://www.tiktok.com/@dfb/video/7349938896706309409>).

- [ ] Salzkartoffeln (im Clip: „normale Kartoffeln“)
- [ ] Pommes Frites
- [ ] Bratkartoffeln
- [ ] Pellkartoffeln
- [ ] Kartoffelpüree
- [ ] Kartoffelchips
- [ ] Süßkartoffeln
- [ ] Kartoffelgratin
- [ ] Gnocchi
- [ ] Smiley-Pommes

Für jeden Eintrag: Bild in `tmp/raw-images/<slug>.<endung>` ablegen,
`scripts/optimize-images.sh --dry-run` prüfen, anschließend ohne `--dry-run`
ausführen und die Zeile in der Quellen-Tabelle vervollständigen.

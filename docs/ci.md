# CI & lokale Checks

Der Workflow [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) läuft bei jedem Pull Request auf `main` und bei jedem Push auf `main`.

## Was läuft in der CI?

1. **Datenvalidierung:** `node scripts/validate-data.mjs` prüft das Manifest `data/categories/manifest.json` und jede Kategorie-Datei unter `data/**/*.json`.
   - Gültiges JSON und Pflichtfelder `id`, `name` (oder `title`), `items`
   - Manifest: nicht-leeres `categories`-Array mit eindeutigen `id`s, `name`, sicheren relativen `dataFile`/`assetDir`-Pfaden und gültigem `defaultCategory`
   - Eindeutige Item-`id`s innerhalb einer Kategorie und eindeutige Kategorie-`id`s über Dateien hinweg; Kategorie-`id` muss zum Manifest-Eintrag passen
   - Jedes Item hat `id`, `name` und ein sicheres relatives `image` (kein URL-Schema/Hotlink, kein führender Slash, kein `..`)
   - Optionales `tier` nur `"classic"`, `"staple"` oder `"wildcard"`
   - Optionales `slots` (positive ganze Zahl, Standard 10); mindestens so viele Einträge in `items`; Warnung bei mehr als 10 Einträgen mit weniger als 4 `"classic"`-Einträgen
   - Warnung, falls eine referenzierte Bilddatei nicht existiert; Fehler bei Bilddateien ≤ 1 KB oder ungültigem WebP-Header
   - Existiert keine `data/**/*.json`, wird die Prüfung mit Hinweis übersprungen (Exit-Code 0)
2. **Syntaxprüfung:** Falls `app.js` existiert, läuft `node --check app.js`; andernfalls wird die Prüfung mit Hinweis übersprungen.

## Lokale Checks

Vor dem Push im Repository-Root ausführen:

```sh
node scripts/validate-data.mjs
node --check app.js
```

Eine einzelne Datei kann gezielt geprüft werden:

```sh
node scripts/validate-data.mjs data/potatoes.json
```

Der Validator braucht nur Node (Standardbibliothek, keine Installation, kein npm). Fehler führen zu Exit-Code 1, Warnungen zu Exit-Code 0.

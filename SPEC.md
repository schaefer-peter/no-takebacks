# NoTakebacks – SPEC v1

## 1. Ziel

NoTakebacks ist ein Blind-Draft-Ranking als statische Web-App: Nutzerinnen und Nutzer bringen eine feste Auswahl von Gerichten in eine Rangfolge von 1 bis 10 – nur anhand von Bild und Name, ohne Bewertungen, Punkte oder Beschreibungen. v1 ist bewusst klein und kommt ohne Framework, Build-Step, Backend oder Login aus.

## 2. Scope v1

- Startkategorie: **Kartoffelgerichte** (10 Gerichte); weitere Kategorien werden über `data/categories/manifest.json` eingebunden und in der Oberfläche auswählbar.
- Blind-Draft mit den Rängen 1–10; jeder Rang wird genau einmal vergeben, nichts wird überschrieben.
- Karten zeigen ausschließlich Bild und Name.
- Bedienung per Drag & Drop, mit Tap-Fallback (Touch).
- Abschluss-Screen mit der finalen Rangfolge und PNG-Export über Canvas.
- Reine statische Dateien, direkt auf GitHub Pages lauffähig.

## 3. Nicht in v1

- Speichern oder Teilen von Ergebnissen, Konten, Backend, Tracking.
- Bilder-Upload oder Anlegen/Bearbeiten von Kategorien im Browser.
- Kommentare, Punkte, Schulnoten oder Teil-Rankings.

## 4. Statische Struktur

```text
index.html            Seite, Markup, Canvas-Export-Button
style.css             komplettes Styling (responsiv, touch-freundlich)
app.js                gesamte Logik (Daten laden, Draft, Tap/Drag, Export)
data/categories/manifest.json   Kategorie-Übersicht (id, name, dataFile, assetDir)
data/potatoes.json              Startkategorie + 10 Gerichte
data/categories/<id>.json       Weitere Kategorien
assets/potatoes/                Bilder der Gerichte
assets/<assetDir>/              Bilder weiterer Kategorien
```

Regeln:

- Keine Frameworks, keine Build-Tools, keine externen Abhängigkeiten oder CDNs – nur HTML, CSS, JS.
- Alle Pfade relativ (kein führendes `/`), damit die App unter `https://<user>.github.io/no-takebacks/` läuft.
- `app.js` und `style.css` werden von `index.html` eingebunden; die App wird über HTTP ausgeliefert (GitHub Pages oder lokaler Static-Server), nicht per `file://`.

## 5. Datenmodell

`data/potatoes.json`:

```json
{
  "id": "potatoes",
  "name": "Kartoffelgerichte",
  "items": [
    {
      "id": "bratkartoffeln",
      "name": "Bratkartoffeln",
      "image": "assets/potatoes/bratkartoffeln.webp",
      "tier": "classic"
    }
  ]
}
```

- `id`: eindeutiger Slug der Kategorie (über alle `data/*.json` hinweg) bzw. des Gerichts (innerhalb der Kategorie).
- `name`: Anzeigename auf der Karte (und `alt`-Text des Bildes). Pflichtfeld der Kategorie und jedes Items.
- `image`: relativer Pfad zum Bild in `assets/<kategorie>/` – kein URL-Schema/Hotlink, kein führender Slash und kein `..`.
- `tier` (optional): `"classic"`, `"staple"` oder `"wildcard"`; ohne Angabe wird das Item für die Draft-Auswahl wie `"staple"` behandelt.
- `items`: mindestens 10 Einträge mit eindeutigen `id`s. Ein optionales `slots` (positive ganze Zahl, Standard 10) legt die Mindestanzahl fest. Datasets mit mehr als 10 Einträgen sind erlaubt; dann sollten mindestens 4 `"classic"`-Einträge vorhanden sein.
- Weitere Kategorien werden in `data/categories/manifest.json` gelistet:

```json
{
  "defaultCategory": "potatoes",
  "categories": [
    {
      "id": "potatoes",
      "name": "Kartoffelgerichte",
      "dataFile": "data/potatoes.json",
      "assetDir": "assets/potatoes"
    }
  ]
}
```

- `id` muss mit der Kategorie-`id` in `dataFile` übereinstimmen; `name` ist der Anzeigename, `dataFile` und optional `assetDir` sind sichere relative Pfade (Standard `assets/<id>`). Die App lädt das Manifest und blendet nicht ladbare Kategorien als „bald“ aus.
- Neue Kategorie = neuer Eintrag im Manifest + `data/categories/<id>.json` + `assets/<assetDir>/`; die Draft-Logik bleibt gleich.

## 6. Ablauf & Draft-Regeln

### 6.1 Start

- Die Kategorie-Daten werden per `fetch` geladen; Fehler (nicht ladbar, ungültiges JSON, weniger als 10 Items, doppelte `id`s, ungültige `tier`-Werte oder unsichere Bildpfade) erscheinen als verständliche Meldung.
- Die 10 Karten werden vorab gezogen und gemischt (Deck); sichtbar ist immer nur die aktuelle Karte, die übrigen bleiben verdeckt.
- Die 10 Rang-Plätze sind leer und mit „1“ bis „10“ beschriftet. **Rang 1 ist die beste Platzierung**, Rang 10 die schlechteste.
- Der Zustand wird nicht gespeichert; ein Neuladen startet den Draft neu.

### 6.2 Karten (blind)

- Jede Karte zeigt **nur Bild und Name**.
- Keine Punkte, Sterne, Noten, Beschreibungen, Zutaten, Preise oder sonstige Hinweise auf eine Reihenfolge.
- Die Reihenfolge des Decks ist zufällig gemischt und bleibt während des Drafts unverändert; kommende Karten sind weder als Bild noch als Name im DOM sichtbar.

### 6.3 Zuweisen

- Erst nachdem die aktuelle Karte auf einem freien Rang platziert wurde, wird die nächste Karte des Decks aufgedeckt; eine Fortschrittsanzeige („Karte 1 von 10“) zeigt die verbleibenden Entscheidungen.
- **Drag & Drop:** Karte aus dem Pool auf einen freien Rang ziehen und dort loslassen → Karte ist zugewiesen.
- **Tap-Fallback:** Karte antippen (wird ausgewählt und hervorgehoben), dann freien Rang antippen → zugewiesen. Erneutes Antippen der Karte hebt die Auswahl auf.
- **Schnellwahl:** Unter der aktuellen Karte stehen die Ränge 1–10 als kompakte Zahlenleiste. Ein Tap auf einen freien Rang legt die aktuelle Karte direkt ab, ohne Auswahl der Karte und ohne Scrollen. Belegte Ränge zeigen ein kleines Vorschaubild und können angetippt werden, um die dort liegende Karte zum Verschieben auszuwählen; die Zahlenleiste ist auch Drop-Ziel beim Ziehen.
- **Belegter Rang:** Zuweisen ist nicht möglich. Der Rang bleibt unverändert, die Karte wird nicht abgelegt; kurzes visuelles Feedback (z. B. Rahmen/Wackeln) am Rang.
- Es gibt **kein Überschreiben, kein Verdrängen und kein automatisches Umsortieren**.

### 6.4 Zugewiesene Karten

- Eine zugewiesene Karte bleibt auf ihrem Rang fixiert und kann weder per Drag noch per Tap auf einen anderen Rang verschoben oder ausgewählt werden.
- Belegte Ränge sind für die aktuelle Karte keine gültigen Ziele; es gilt weiterhin 6.3: keine Überschreibung.
- Zurücklegen in den Pool ist in v1 nicht vorgesehen.

### 6.5 Abschluss

- Sobald alle 10 Ränge belegt sind, erscheint der Abschluss-Screen (ohne automatischen Export).
- Er zeigt die Ränge 1–10 mit Bild und Name in der finalen Reihenfolge sowie die Buttons „Als PNG speichern“ und „Nochmal starten“ (setzt alles zurück).

## 7. Canvas-PNG-Export

- Der Export entsteht vollständig im Browser per Canvas 2D, ohne Bibliotheken, und wird als PNG heruntergeladen.
- Inhalt: Titel „NoTakebacks“, Kategoriename, Rangnummern 1–10, Bilder und Namen in der finalen Reihenfolge.
- Format: Hochformat, 1080 × 1920 px, Systemschriftarten.
- Dateiname: `notakebacks-<kategorie-id>.png` (z. B. `notakebacks-potatoes.png`).
- Bilder werden same-origin geladen, damit der Canvas nicht „getainted“ wird; fehlt ein Bild, wird ein Platzhalter gezeichnet und der Export funktioniert weiter.

## 8. UI / Darstellung

- Mobil zuerst, funktioniert genauso auf Desktop.
- Touch-Ziele mindestens 44 × 44 px; kein reines Hover-Feedback.
- Kartenbilder mit festem Seitenverhältnis und `object-fit: cover`.
- Auswahl, Ziel-Ränge und belegte Ränge sind klar unterscheidbar; keine Animation, die Drag oder Tap verzögert.

## 9. Akzeptanzkriterien v1

- [ ] App läuft ohne Build-Step über GitHub Pages (oder lokalen Static-Server).
- [ ] Die 10 Karten werden nacheinander genau einmal gezeigt (jeweils nur die aktuelle Karte mit Bild + Name); erst nach dem Platzieren wird die nächste aufgedeckt.
- [ ] Jeder Rang 1–10 kann genau einmal belegt werden; belegte Ränge sind weder per Drag noch per Tap überschreibbar.
- [ ] Zuweisen funktioniert per Drag & Drop und per Tap-Fallback.
- [ ] Zugewiesene Karten bleiben auf ihrem Rang fixiert und lassen sich nicht innerhalb der Rangfolge verschieben.
- [ ] Bei 10/10 belegten Rängen erscheint der Abschluss-Screen mit korrekter Reihenfolge.
- [ ] PNG-Export lädt eine gültige PNG-Datei mit Titel, Kategorie, Rängen 1–10, Bildern und Namen herunter.
- [ ] Keine externen Abhängigkeiten, kein Build-Step, keine absoluten Pfade.
- [ ] Neue Kategorie = neue JSON-Datei + Bildordner (+ Auswahl in `app.js`), ohne Logikumbau.

## 10. Später (v1.1+)

- Ergebnis speichern oder per Link teilen.
- Vollständige Tastaturbedienung mit Ansagen (ARIA live).

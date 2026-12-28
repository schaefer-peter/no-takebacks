# Bilder: Kartoffelgerichte

Dieses Verzeichnis ist für die lokalen Gerichtebilder vorgesehen. Die App lädt
jedes Bild über den relativen Pfad aus `data/potatoes.json`, also
`assets/potatoes/<gericht-id>.webp`.

## Regeln

- Nur lokale Dateien in diesem Ordner verwenden – **keine externen Hotlinks**
  oder CDN-URLs.
- Format: WebP, Querformat mit festem Seitenverhältnis **4:3** (z. B. 800 × 600
  oder 1200 × 900 px). Die App schneidet Bilder per `object-fit: cover` zu.
- Dateiname: exakt `<gericht-id>.webp` (siehe Tabelle). Groß-/Kleinschreibung
  beachten.
- Darstellung: Die Karten zeigen nur Bild und Name. Keine Texte, Punkte,
  Sterne oder Rang-Hinweise in die Bilder einbauen.
- Rechte: Nur Bilder verwenden, für die eine passende Nutzungserlaubnis
  vorliegt.
- Fehlende Bilder sind kein Fehler: Die App zeigt dann automatisch einen
  Platzhalter, und auch der PNG-Export funktioniert weiter. Für die
  Veröffentlichung sollten trotzdem alle Dateien ergänzt werden.

## Erwartete Dateien

| Datei | ID | Name | Tier |
| --- | --- | --- | --- |
| `pommes.webp` | `pommes` | Pommes | classic |
| `kartoffelpueree.webp` | `kartoffelpueree` | Kartoffelpüree | classic |
| `bratkartoffeln.webp` | `bratkartoffeln` | Bratkartoffeln | classic |
| `kartoffelsalat.webp` | `kartoffelsalat` | Kartoffelsalat | classic |
| `salzkartoffeln.webp` | `salzkartoffeln` | Salzkartoffeln | classic |
| `ofenkartoffel.webp` | `ofenkartoffel` | Ofenkartoffel | classic |
| `kartoffelsuppe.webp` | `kartoffelsuppe` | Kartoffelsuppe | classic |
| `kartoffelgratin.webp` | `kartoffelgratin` | Kartoffelgratin | classic |
| `kartoffelkloesse.webp` | `kartoffelkloesse` | Kartoffelklöße | classic |
| `roesti.webp` | `roesti` | Rösti | classic |
| `chips.webp` | `chips` | Chips | classic |
| `kartoffelauflauf.webp` | `kartoffelauflauf` | Kartoffelauflauf | classic |
| `pellkartoffeln.webp` | `pellkartoffeln` | Pellkartoffeln | classic |
| `kartoffelspalten.webp` | `kartoffelspalten` | Kartoffelspalten | classic |
| `kartoffelpfanne.webp` | `kartoffelpfanne` | Kartoffelpfanne | classic |
| `suesskartoffeln.webp` | `suesskartoffeln` | Süßkartoffeln | staple |
| `kartoffelkroketten.webp` | `kartoffelkroketten` | Kartoffelkroketten | staple |
| `kartoffeltaschen.webp` | `kartoffeltaschen` | Kartoffeltaschen | staple |
| `kartoffelbrot.webp` | `kartoffelbrot` | Kartoffelbrot | staple |
| `kartoffelplaetzchen.webp` | `kartoffelplaetzchen` | Kartoffelplätzchen | staple |
| `kartoffelpuffer.webp` | `kartoffelpuffer` | Kartoffelpuffer | staple |
| `reibekuchen.webp` | `reibekuchen` | Reibekuchen | staple |
| `kartoffelomelett.webp` | `kartoffelomelett` | Kartoffelomelett | staple |
| `kartoffelgulasch.webp` | `kartoffelgulasch` | Kartoffelgulasch | staple |
| `kartoffelcurry.webp` | `kartoffelcurry` | Kartoffelcurry | staple |
| `kartoffelspiesse.webp` | `kartoffelspiesse` | Kartoffelspieße | staple |
| `kartoffelwrap.webp` | `kartoffelwrap` | Kartoffel-Wrap | staple |
| `kartoffelsticks.webp` | `kartoffelsticks` | Kartoffelsticks | staple |
| `kartoffelpizza.webp` | `kartoffelpizza` | Kartoffelpizza | staple |
| `kartoffelquiche.webp` | `kartoffelquiche` | Kartoffelquiche | staple |
| `kartoffelbaellchen.webp` | `kartoffelbaellchen` | Kartoffelbällchen | staple |
| `kartoffel-hack-auflauf.webp` | `kartoffel-hack-auflauf` | Kartoffel-Hack-Auflauf | staple |
| `suesskartoffel-curry.webp` | `suesskartoffel-curry` | Süßkartoffel-Curry | staple |
| `suesskartoffel-bowl.webp` | `suesskartoffel-bowl` | Süßkartoffel-Bowl | staple |
| `kartoffel-spinat-auflauf.webp` | `kartoffel-spinat-auflauf` | Kartoffel-Spinat-Auflauf | staple |
| `kartoffel-smileys.webp` | `kartoffel-smileys` | Kartoffel-Smileys | wildcard |
| `rohe-kartoffel.webp` | `rohe-kartoffel` | Rohe Kartoffel | wildcard |
| `kartoffelkuchen.webp` | `kartoffelkuchen` | Kartoffelkuchen | wildcard |
| `kartoffelkekse.webp` | `kartoffelkekse` | Kartoffelkekse | wildcard |
| `kartoffel-eis.webp` | `kartoffel-eis` | Kartoffel-Eis | wildcard |
| `kartoffel-brownies.webp` | `kartoffel-brownies` | Kartoffel-Brownies | wildcard |
| `kartoffel-waffeln.webp` | `kartoffel-waffeln` | Kartoffel-Waffeln | wildcard |
| `kartoffel-tarte.webp` | `kartoffel-tarte` | Kartoffel-Tarte | wildcard |
| `kartoffel-ramen.webp` | `kartoffel-ramen` | Kartoffel-Ramen | wildcard |
| `kartoffel-sushi.webp` | `kartoffel-sushi` | Kartoffel-Sushi | wildcard |
| `kartoffel-burrito.webp` | `kartoffel-burrito` | Kartoffel-Burrito | wildcard |
| `kartoffel-nachos.webp` | `kartoffel-nachos` | Kartoffel-Nachos | wildcard |
| `kartoffel-schokolade.webp` | `kartoffel-schokolade` | Kartoffel-Schokolade | wildcard |
| `kartoffel-tiramisu.webp` | `kartoffel-tiramisu` | Kartoffel-Tiramisu | wildcard |
| `kartoffel-milkshake.webp` | `kartoffel-milkshake` | Kartoffel-Milkshake | wildcard |

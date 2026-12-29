import fs from "node:fs";
import path from "node:path";

const manifestPath = "data/categories/manifest.json";
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

if (!Array.isArray(manifest.categories) || manifest.categories.length === 0) {
  console.error("FEHLER: Manifest enthält keine Kategorien.");
  process.exit(1);
}

let checkedFiles = 0;
let errors = 0;

for (const cat of manifest.categories) {
  if (!fs.existsSync(cat.dataFile)) {
    console.log(`SKIP   ${cat.id} (${cat.dataFile} noch nicht vorhanden)`);
    continue;
  }

  const raw = JSON.parse(fs.readFileSync(cat.dataFile, "utf8"));
  const items = Array.isArray(raw) ? raw : raw.items;
  checkedFiles++;

  if (!Array.isArray(items) || items.length === 0) {
    console.error(`FEHLER ${cat.id}: keine items in ${cat.dataFile}`);
    errors++;
    continue;
  }

  const seenIds = new Set();
  let missingAssets = 0;

  for (const item of items) {
    if (!item?.id || !item?.name) {
      console.error(`FEHLER ${cat.id}: Eintrag ohne id/name`);
      errors++;
      continue;
    }
    if (seenIds.has(item.id)) {
      console.error(`FEHLER ${cat.id}: doppelte id "${item.id}"`);
      errors++;
    }
    seenIds.add(item.id);

    const webpPath = path.join(cat.assetDir, `${item.id}.webp`);
    if (!fs.existsSync(webpPath)) {
      console.error(`MISSING ${cat.id}: ${webpPath}`);
      missingAssets++;
    }
  }

  if (missingAssets === 0) {
    console.log(`OK     ${cat.dataFile} (${items.length} Einträge, Assets komplett)`);
  } else {
    errors += missingAssets;
  }
}

if (errors > 0) {
  console.error(`\nValidierung fehlgeschlagen: ${errors} Fehler.`);
  process.exit(1);
}

console.log(`Datenvalidierung erfolgreich: ${checkedFiles} Datei(en) geprüft.`);

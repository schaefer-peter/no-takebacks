#!/usr/bin/env node
/**
 * Validiert Kategorie-Dateien unter data/**\/*.json (optional auch explizit
 * übergebene Dateien) sowie das Kategorie-Manifest
 * data/categories/manifest.json. Nur Node-Standardbibliothek, keine
 * Abhängigkeiten.
 *
 * Exit-Code 0: alles gültig (Warnungen erlaubt) oder keine Dateien vorhanden.
 * Exit-Code 1: mindestens ein Validierungsfehler.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = join(ROOT, "data");
const MANIFEST_PATH = join(ROOT, "data", "categories", "manifest.json");
const VALID_TIERS = new Set(["classic", "staple", "wildcard"]);
const DEFAULT_SLOTS = 10;
const MIN_IMAGE_BYTES = 1024;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function isSafeRelativePath(value) {
  if (typeof value !== "string" || value.trim() === "" || value !== value.trim()) {
    return false;
  }
  if (value.startsWith("/") || value.includes("\\")) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return false;
  if (value.split("/").includes("..")) return false;
  return true;
}

function validateCategory(data) {
  const errors = [];
  const warnings = [];
  const fail = (message) => errors.push(message);
  const warn = (message) => warnings.push(message);

  if (!isPlainObject(data)) {
    fail("Wurzel muss ein JSON-Objekt sein.");
    return { errors, warnings };
  }

  for (const field of ["id", "items"]) {
    if (!hasOwn(data, field)) {
      fail(`Pflichtfeld "${field}" fehlt.`);
    }
  }
  const hasTitle = hasOwn(data, "title");
  const hasName = hasOwn(data, "name");
  if (!hasTitle && !hasName) {
    fail('Pflichtfeld "name" (oder "title") fehlt.');
  }

  if (hasOwn(data, "id") && (typeof data.id !== "string" || data.id.trim() === "")) {
    fail('"id" muss ein nicht-leerer String sein.');
  }
  if (hasTitle && (typeof data.title !== "string" || data.title.trim() === "")) {
    fail('"title" muss ein nicht-leerer String sein.');
  }
  if (hasName && (typeof data.name !== "string" || data.name.trim() === "")) {
    fail('"name" muss ein nicht-leerer String sein.');
  }

  const slotsValid = Number.isInteger(data.slots) && data.slots > 0;
  if (hasOwn(data, "slots") && !slotsValid) {
    fail('"slots" muss eine positive ganze Zahl sein.');
  }
  const slots = slotsValid ? data.slots : DEFAULT_SLOTS;

  if (hasOwn(data, "items") && !Array.isArray(data.items)) {
    fail('"items" muss ein Array sein.');
  }

  if (Array.isArray(data.items)) {
    const seenIds = new Map();

    data.items.forEach((item, index) => {
      const where = `items[${index}]`;

      if (!isPlainObject(item)) {
        fail(`${where} muss ein Objekt sein.`);
        return;
      }

      for (const field of ["id", "name", "image"]) {
        if (!hasOwn(item, field)) {
          fail(`${where}: Pflichtfeld "${field}" fehlt.`);
        }
      }

      if (hasOwn(item, "id")) {
        if (typeof item.id !== "string" || item.id.trim() === "") {
          fail(`${where}: "id" muss ein nicht-leerer String sein.`);
        } else if (seenIds.has(item.id)) {
          fail(
            `${where}: doppelte id "${item.id}" (bereits in items[${seenIds.get(item.id)}]).`
          );
        } else {
          seenIds.set(item.id, index);
        }
      }

      if (hasOwn(item, "name") && (typeof item.name !== "string" || item.name.trim() === "")) {
        fail(`${where}: "name" muss ein nicht-leerer String sein.`);
      }

      if (hasOwn(item, "image")) {
        const image = item.image;
        if (typeof image !== "string" || image.trim() === "") {
          fail(`${where}: "image" muss ein nicht-leerer String sein.`);
        } else if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(image.trim())) {
          fail(
            `${where}: "image" muss ein relativer Pfad sein, kein URL-Schema/Hotlink ("${image}").`
          );
        } else if (
          image.trim().startsWith("/") ||
          image.trim().startsWith("\\") ||
          image.includes("\\") ||
          image.trim().split("/").includes("..")
        ) {
          fail(
            `${where}: "image" muss ein sicherer relativer Pfad ohne führenden Slash oder ".." sein ("${image}").`
          );
        } else {
          const imagePath = join(ROOT, image.trim());
          if (!existsSync(imagePath)) {
            warn(`${where}: Bilddatei "${image}" nicht gefunden.`);
          } else {
            let stats;
            try {
              stats = statSync(imagePath);
            } catch (error) {
              fail(`${where}: Bilddatei "${image}" nicht lesbar (${error.message}).`);
            }
            if (stats) {
              if (!stats.isFile()) {
                fail(`${where}: Bildpfad "${image}" ist keine Datei.`);
              } else if (stats.size <= MIN_IMAGE_BYTES) {
                fail(
                  `${where}: Bilddatei "${image}" ist mit ${stats.size} Bytes verdächtig klein ` +
                    `(erwartet > ${MIN_IMAGE_BYTES} Bytes).`
                );
              } else if (image.trim().toLowerCase().endsWith(".webp")) {
                try {
                  const header = readFileSync(imagePath).subarray(0, 12);
                  const validWebp =
                    header.length === 12 &&
                    header.toString("ascii", 0, 4) === "RIFF" &&
                    header.toString("ascii", 8, 12) === "WEBP";
                  if (!validWebp) {
                    fail(`${where}: Bilddatei "${image}" ist keine gültige WebP-Datei.`);
                  }
                } catch (error) {
                  fail(`${where}: Bilddatei "${image}" nicht lesbar (${error.message}).`);
                }
              }
            }
          }
        }
      }

      if (hasOwn(item, "tier") && !VALID_TIERS.has(item.tier)) {
        fail(
          `${where}: ungültiges "tier" ${JSON.stringify(item.tier)} ` +
            '(erlaubt: "classic", "staple", "wildcard").'
        );
      }
    });

    if (data.items.length < slots) {
      const slotSource = slotsValid ? "slots" : "Standard";
      fail(
        `Zu wenige Einträge: ${data.items.length} vorhanden, ` +
          `mindestens ${slots} (${slotSource}) erforderlich.`
      );
    }

    if (data.items.length > 10) {
      const classicCount = data.items.filter(
        (item) => isPlainObject(item) && item.tier === "classic"
      ).length;
      if (classicCount < 4) {
        warn(
          `Mehr als 10 Einträge, aber nur ${classicCount} mit tier "classic" ` +
            "(empfohlen: mindestens 4)."
        );
      }
    }
  }

  return { errors, warnings };
}

function validateManifest(manifest) {
  const errors = [];
  const warnings = [];
  const fail = (message) => errors.push(message);
  const warn = (message) => warnings.push(message);
  const entries = [];

  if (!isPlainObject(manifest)) {
    fail("Wurzel muss ein JSON-Objekt sein.");
    return { errors, warnings, entries };
  }

  if (!Array.isArray(manifest.categories) || manifest.categories.length === 0) {
    fail('"categories" muss ein nicht-leeres Array sein.');
    return { errors, warnings, entries };
  }

  const seenIds = new Set();
  const seenDataFiles = new Set();

  manifest.categories.forEach((entry, index) => {
    const where = `categories[${index}]`;

    if (!isPlainObject(entry)) {
      fail(`${where} muss ein Objekt sein.`);
      return;
    }

    for (const field of ["id", "name", "dataFile"]) {
      if (!hasOwn(entry, field)) {
        fail(`${where}: Pflichtfeld "${field}" fehlt.`);
      }
    }

    if (hasOwn(entry, "id")) {
      if (typeof entry.id !== "string" || entry.id.trim() === "") {
        fail(`${where}: "id" muss ein nicht-leerer String sein.`);
      } else if (seenIds.has(entry.id)) {
        fail(`${where}: doppelte id "${entry.id}".`);
      } else {
        seenIds.add(entry.id);
      }
    }

    if (hasOwn(entry, "name") && (typeof entry.name !== "string" || entry.name.trim() === "")) {
      fail(`${where}: "name" muss ein nicht-leerer String sein.`);
    }

    if (hasOwn(entry, "dataFile")) {
      if (!isSafeRelativePath(entry.dataFile)) {
        fail(`${where}: "dataFile" muss ein sicherer relativer Pfad sein.`);
      } else if (seenDataFiles.has(entry.dataFile)) {
        warn(`${where}: "dataFile" "${entry.dataFile}" ist mehrfach gelistet.`);
      } else {
        seenDataFiles.add(entry.dataFile);
        entries.push(entry);
        if (!existsSync(join(ROOT, entry.dataFile))) {
          warn(
            `${where}: dataFile "${entry.dataFile}" für Kategorie "${entry.id}" nicht gefunden – wird übersprungen.`
          );
        }
      }
    }

    if (hasOwn(entry, "assetDir") && !isSafeRelativePath(entry.assetDir)) {
      fail(`${where}: "assetDir" muss ein sicherer relativer Pfad sein.`);
    }
  });

  if (hasOwn(manifest, "defaultCategory")) {
    if (
      typeof manifest.defaultCategory !== "string" ||
      manifest.defaultCategory.trim() === ""
    ) {
      fail('"defaultCategory" muss ein nicht-leerer String sein.');
    } else if (!seenIds.has(manifest.defaultCategory)) {
      fail(
        `"defaultCategory" "${manifest.defaultCategory}" ist keine Kategorie im Manifest.`
      );
    }
  }

  return { errors, warnings, entries };
}

function listJsonFiles(directory) {
  if (!existsSync(directory) || !statSync(directory).isDirectory()) {
    return [];
  }

  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...listJsonFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".json")) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

function createTargetRegistry() {
  const targets = [];
  const seen = new Set();

  return {
    targets,
    add(file, display) {
      const absolute = resolve(file);
      if (seen.has(absolute)) return;
      seen.add(absolute);
      targets.push({ file: absolute, display: display ?? relative(ROOT, absolute) });
    },
  };
}

const args = process.argv.slice(2);
let manifestDisplay = null;
let manifestDataFiles = new Map();
let errorCount = 0;
let warningCount = 0;
const registry = createTargetRegistry();

if (args.length > 0) {
  for (const arg of args) {
    registry.add(resolve(process.cwd(), arg), arg);
  }
} else {
  if (existsSync(MANIFEST_PATH)) {
    manifestDisplay = relative(ROOT, MANIFEST_PATH);
    let manifestRaw;
    try {
      manifestRaw = readFileSync(MANIFEST_PATH, "utf8");
    } catch (error) {
      console.error(`FEHLER ${manifestDisplay}: Datei nicht lesbar (${error.message})`);
      errorCount += 1;
    }

    if (manifestRaw !== undefined) {
      let manifest;
      try {
        manifest = JSON.parse(manifestRaw);
      } catch (error) {
        console.error(`FEHLER ${manifestDisplay}: ungültiges JSON (${error.message})`);
        errorCount += 1;
      }

      if (manifest !== undefined) {
        const { errors, warnings, entries } = validateManifest(manifest);
        warningCount += warnings.length;
        errorCount += errors.length;

        if (errors.length === 0 && warnings.length === 0) {
          console.log(`OK     ${manifestDisplay}`);
        }
        for (const warning of warnings) {
          console.warn(`WARNUNG ${manifestDisplay}: ${warning}`);
        }
        for (const error of errors) {
          console.error(`FEHLER ${manifestDisplay}: ${error}`);
        }

        for (const entry of entries) {
          const file = join(ROOT, entry.dataFile);
          if (existsSync(file)) {
            manifestDataFiles.set(resolve(file), entry.id);
            registry.add(file);
          }
        }
      }
    }
  }

  for (const file of listJsonFiles(DATA_DIR)) {
    if (resolve(file) === resolve(MANIFEST_PATH)) continue;
    registry.add(file);
  }
}

const targets = registry.targets;

if (targets.length === 0 && manifestDisplay === null) {
  console.log(
    "Hinweis: Keine data/*.json-Dateien gefunden – Validierung wird übersprungen."
  );
  process.exit(0);
}

const categoryIds = new Set();

for (const { file, display } of targets) {
  let raw;
  try {
    raw = readFileSync(file, "utf8");
  } catch (error) {
    console.error(`FEHLER ${display}: Datei nicht lesbar (${error.message})`);
    errorCount += 1;
    continue;
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    console.error(`FEHLER ${display}: ungültiges JSON (${error.message})`);
    errorCount += 1;
    continue;
  }

  const { errors, warnings } = validateCategory(data);

  if (isPlainObject(data) && typeof data.id === "string" && data.id.trim() !== "") {
    if (categoryIds.has(data.id)) {
      errors.push(
        `Kategorie-id "${data.id}" wird bereits in einer anderen Datei verwendet.`
      );
    } else {
      categoryIds.add(data.id);
    }

    const manifestId = manifestDataFiles.get(resolve(file));
    if (manifestId && manifestId !== data.id) {
      errors.push(
        `Kategorie-id "${data.id}" weicht vom Manifest-Eintrag "${manifestId}" ab.`
      );
    }
  }

  warningCount += warnings.length;
  errorCount += errors.length;

  if (errors.length === 0 && warnings.length === 0) {
    console.log(`OK     ${display}`);
  }

  for (const warning of warnings) {
    console.warn(`WARNUNG ${display}: ${warning}`);
  }
  for (const error of errors) {
    console.error(`FEHLER ${display}: ${error}`);
  }
}

if (errorCount > 0) {
  console.error(
    `\nDatenvalidierung fehlgeschlagen: ${errorCount} Fehler, ${warningCount} Warnung(en).`
  );
  process.exit(1);
}

const checkedFiles = targets.length + (manifestDisplay !== null ? 1 : 0);
console.log(
  `Datenvalidierung erfolgreich: ${checkedFiles} Datei(en) geprüft` +
    (warningCount > 0 ? `, ${warningCount} Warnung(en).` : ".")
);

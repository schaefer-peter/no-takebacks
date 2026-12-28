#!/usr/bin/env node
/**
 * Validiert Kategorie-Dateien unter data/*.json (optional auch explizit
 * übergebene Dateien). Nur Node-Standardbibliothek, keine Abhängigkeiten.
 *
 * Exit-Code 0: alles gültig (Warnungen erlaubt) oder keine data/*.json vorhanden.
 * Exit-Code 1: mindestens ein Validierungsfehler.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = join(ROOT, "data");
const VALID_TIERS = new Set(["classic", "staple", "wildcard"]);
const DEFAULT_SLOTS = 10;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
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
        } else if (!existsSync(join(ROOT, image.trim()))) {
          warn(`${where}: Bilddatei "${image}" nicht gefunden.`);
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

function discoverTargets(args) {
  if (args.length > 0) {
    return args.map((arg) => {
      const file = resolve(process.cwd(), arg);
      return { file, display: arg };
    });
  }

  if (!existsSync(DATA_DIR) || !statSync(DATA_DIR).isDirectory()) {
    return [];
  }

  return readdirSync(DATA_DIR)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => {
      const file = join(DATA_DIR, name);
      return { file, display: `data/${name}`, isFile: () => statSync(file).isFile() };
    })
    .filter((target) => target.isFile());
}

const targets = discoverTargets(process.argv.slice(2));

if (targets.length === 0) {
  console.log(
    "Hinweis: Keine data/*.json-Dateien gefunden – Validierung wird übersprungen."
  );
  process.exit(0);
}

let errorCount = 0;
let warningCount = 0;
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

console.log(
  `Datenvalidierung erfolgreich: ${targets.length} Datei(en) geprüft` +
    (warningCount > 0 ? `, ${warningCount} Warnung(en).` : ".")
);

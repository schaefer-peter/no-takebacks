#!/usr/bin/env node
// Lädt fehlende Gericht-Bilder über die Wikimedia-Commons-API nach
// tmp/raw-images/<id>.<ext> und protokolliert Quelle/Lizenz in
// tmp/image-manifest.json. Reines Node.js, keine externen Abhängigkeiten.

import {
  access,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..');

const DATA_FILE = path.join(ROOT_DIR, 'data', 'potatoes.json');
const QUERIES_FILE = path.join(SCRIPT_DIR, 'image-queries.json');
const ASSETS_DIR = path.join(ROOT_DIR, 'assets', 'potatoes');
const RAW_DIR = path.join(ROOT_DIR, 'tmp', 'raw-images');
const MANIFEST_FILE = path.join(ROOT_DIR, 'tmp', 'image-manifest.json');

const API_URL = 'https://commons.wikimedia.org/w/api.php';
const USER_AGENT =
  'no-takebacks-image-fetcher/1.0 (https://github.com/schaefer-peter/no-takebacks)';
const REQUEST_INTERVAL_MS = 1750;
const MAX_ATTEMPTS = 3;
const BUSY_RETRY_BASE_MS = 3500;

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function usage() {
  console.log(`Usage: node scripts/fetch-images.mjs [OPTIONEN]

Sucht für fehlende Gerichte aus data/potatoes.json lizenzfreie bzw. frei
lizenzierte Bilder auf Wikimedia Commons und lädt sie nach
tmp/raw-images/<id>.<ext>. Quelle, Lizenz und Autor*in werden in
tmp/image-manifest.json protokolliert.

Optionen:
  --dry-run         Nur Suchtreffer, Bild-URL und Lizenz anzeigen, nichts schreiben
  --limit=<n>       Maximal n fehlende Bilder abrufen (für erste Testläufe)
  --only=<id1,id2>  Nur bestimmte IDs verarbeiten
  --force           Vorhandene Rohdateien in tmp/raw-images/ überschreiben
  -h, --help        Diese Hilfe anzeigen

Beispiele:
  node scripts/fetch-images.mjs --dry-run --limit=3
  node scripts/fetch-images.mjs --only=pommes,roesti
  node scripts/fetch-images.mjs --force
  ./scripts/optimize-images.sh`);
}

function fail(message) {
  console.error(`Fehler: ${message}`);
  process.exit(2);
}

function parsePositiveInteger(value, flag) {
  if (!/^[1-9]\d*$/.test(value)) {
    fail(`${flag} erwartet eine positive ganze Zahl.`);
  }
  return Number(value);
}

function parseArgs(argv) {
  const options = {
    dryRun: false,
    force: false,
    limit: null,
    only: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--force') {
      options.force = true;
    } else if (arg === '-h' || arg === '--help') {
      usage();
      process.exit(0);
    } else if (arg === '--limit' || arg.startsWith('--limit=')) {
      const value =
        arg === '--limit'
          ? argv[++i]
          : arg.slice('--limit='.length);
      if (value === undefined) {
        fail('--limit erwartet eine positive ganze Zahl.');
      }
      options.limit = parsePositiveInteger(value, '--limit');
    } else if (arg === '--only' || arg.startsWith('--only=')) {
      const value =
        arg === '--only'
          ? argv[++i]
          : arg.slice('--only='.length);
      if (value === undefined) {
        fail('--only erwartet eine kommagetrennte Liste von IDs.');
      }
      const ids = value
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);
      if (ids.length === 0) {
        fail('--only erwartet mindestens eine ID.');
      }
      if (!options.only) {
        options.only = new Set();
      }
      for (const id of ids) {
        options.only.add(id);
      }
    } else {
      fail(`Unbekannte Option: ${arg}`);
    }
  }

  return options;
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function relativePath(filePath) {
  return path.relative(ROOT_DIR, filePath).split(path.sep).join('/');
}

async function readJsonFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function loadQueries() {
  if (!(await fileExists(QUERIES_FILE))) {
    return {};
  }

  const data = await readJsonFile(QUERIES_FILE);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(
      `${relativePath(QUERIES_FILE)} muss ein JSON-Objekt { "<id>": "<suchbegriff>" } enthalten.`,
    );
  }

  const queries = {};
  for (const [id, value] of Object.entries(data)) {
    if (typeof value === 'string' && value.trim()) {
      queries[id] = value.trim();
    }
  }
  return queries;
}

async function loadManifest() {
  if (!(await fileExists(MANIFEST_FILE))) {
    return {};
  }

  const data = await readJsonFile(MANIFEST_FILE);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(
      `${relativePath(MANIFEST_FILE)} muss ein JSON-Objekt mit Einträgen pro ID enthalten.`,
    );
  }
  return data;
}

async function writeManifest(manifest) {
  await mkdir(path.dirname(MANIFEST_FILE), { recursive: true });
  const tempFile = `${MANIFEST_FILE}.tmp`;
  await writeFile(
    tempFile,
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );
  await rename(tempFile, MANIFEST_FILE);
}

async function findRawFiles(id) {
  if (!(await fileExists(RAW_DIR))) {
    return [];
  }

  const entries = await readdir(RAW_DIR, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && path.parse(entry.name).name === id)
    .map((entry) => entry.name)
    .sort();
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function retryDelayMs(attempt) {
  return Math.min(attempt * 1200, 5000);
}

let lastRequestAt = 0;

async function paceRequest() {
  const waitMs = lastRequestAt + REQUEST_INTERVAL_MS - Date.now();
  if (waitMs > 0) {
    await sleep(waitMs);
  }
  lastRequestAt = Date.now();
}

async function singleFetch(url, headers = {}, timeoutMs = 20000) {
  await paceRequest();
  return fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      ...headers,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function isTransientStatus(status) {
  return status === 429 || status >= 500;
}

function isTransientErrorCode(code) {
  return /too-busy|ratelimit|timeout|maxlag|readonly|internal|service/i.test(
    code,
  );
}

function buildSearchUrl(query) {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: query,
    gsrnamespace: '6',
    gsrlimit: '10',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|mime|size',
    iiurlwidth: '1000',
    maxlag: '5',
    format: 'json',
  });
  return `${API_URL}?${params.toString()}`;
}

function parseRetryAfter(value) {
  if (!value) {
    return null;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }
  const timestamp = Date.parse(value);
  if (Number.isFinite(timestamp)) {
    return Math.max(0, timestamp - Date.now());
  }
  return null;
}

function retryDelayFor(attempt, error) {
  if (Number.isFinite(error?.retryDelayMs)) {
    return error.retryDelayMs;
  }
  return retryDelayMs(attempt);
}

async function fetchJson(url) {
  let lastError;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await singleFetch(url, {
        Accept: 'application/json',
      });
      const retryAfterMs = parseRetryAfter(
        response.headers.get('retry-after'),
      );

      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} bei der API-Abfrage`);
        error.permanent = !isTransientStatus(response.status);
        if (response.status === 429 || response.status === 503) {
          error.retryDelayMs =
            retryAfterMs ?? attempt * BUSY_RETRY_BASE_MS;
        }
        // Body konsumieren, um die Verbindung sauber zu schließen.
        await response.text().catch(() => '');
        throw error;
      }

      const data = await response.json();
      if (data && data.error) {
        const code = data.error.code || 'unknown';
        const info = data.error.info ? ` – ${data.error.info}` : '';
        const error = new Error(`Wikimedia-API-Fehler ${code}${info}`);
        error.permanent = !isTransientErrorCode(code);
        if (code === 'cirrussearch-too-busy-error') {
          error.retryDelayMs =
            retryAfterMs ?? attempt * BUSY_RETRY_BASE_MS;
        }
        throw error;
      }
      return data;
    } catch (error) {
      lastError = error;
      if (error.permanent) {
        throw error;
      }
      if (attempt < MAX_ATTEMPTS) {
        await sleep(retryDelayFor(attempt, error));
      }
    }
  }

  throw lastError;
}

function cleanMetadata(value) {
  if (typeof value !== 'string') {
    return '';
  }

  return value
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (match, hex) => {
      const code = Number.parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : match;
    })
    .replace(/&#(\d+);/g, (match, decimal) => {
      const code = Number.parseInt(decimal, 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : match;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

async function searchImage(query) {
  const data = await fetchJson(buildSearchUrl(query));
  const pages = data?.query?.pages
    ? Object.values(data.query.pages)
    : [];

  pages.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));

  for (const page of pages) {
    const info = Array.isArray(page.imageinfo) ? page.imageinfo[0] : null;
    if (!info) {
      continue;
    }

    const mime = String(info.mime || '').toLowerCase();
    if (!(mime in MIME_TO_EXT)) {
      continue;
    }

    const downloadUrl = info.thumburl || info.url;
    if (!downloadUrl) {
      continue;
    }

    const meta = info.extmetadata || {};
    const license =
      cleanMetadata(meta.LicenseShortName?.value) ||
      cleanMetadata(meta.License?.value) ||
      'unbekannt';
    const artist = cleanMetadata(meta.Artist?.value) || '';
    const sourceUrl =
      info.descriptionurl ||
      (page.title
        ? `https://commons.wikimedia.org/wiki/${encodeURIComponent(
            page.title.replace(/ /g, '_'),
          )}`
        : null);

    return {
      title: page.title || '',
      downloadUrl,
      sourceUrl,
      license,
      artist,
      mime,
    };
  }

  return null;
}

async function downloadImage(url, expectedMime) {
  let lastError;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await singleFetch(
        url,
        { Accept: Object.keys(MIME_TO_EXT).join(',') },
        30000,
      );

      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} beim Bild-Download`);
        error.permanent = !isTransientStatus(response.status);
        // Body konsumieren, um die Verbindung sauber zu schließen.
        await response.text().catch(() => '');
        throw error;
      }

      const contentType = String(
        response.headers.get('content-type') || '',
      )
        .split(';')[0]
        .trim()
        .toLowerCase();
      const mime = contentType || String(expectedMime || '').toLowerCase();
      if (!(mime in MIME_TO_EXT)) {
        const error = new Error(
          `Nicht unterstütztes Bildformat: ${contentType || 'unbekannt'}`,
        );
        error.permanent = true;
        await response.body?.cancel().catch(() => {});
        throw error;
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length === 0) {
        const error = new Error('Heruntergeladene Bilddatei ist leer');
        error.permanent = true;
        throw error;
      }

      return { buffer, mime, ext: MIME_TO_EXT[mime] };
    } catch (error) {
      lastError = error;
      if (error.permanent) {
        throw error;
      }
      if (attempt < MAX_ATTEMPTS) {
        await sleep(retryDelayMs(attempt));
      }
    }
  }

  throw lastError;
}

function baseEntry(item, query, previous) {
  return {
    id: item.id,
    name: item.name,
    query,
    status: '',
    localFile: previous?.localFile ?? null,
    sourceUrl: previous?.sourceUrl ?? null,
    license: previous?.license ?? null,
    artist: previous?.artist ?? null,
  };
}

function emptySourceEntry(item, query, status) {
  return {
    id: item.id,
    name: item.name,
    query,
    status,
    localFile: null,
    sourceUrl: null,
    license: null,
    artist: null,
  };
}

function printDryRun(item, query, result) {
  console.log(`[dry-run] ${item.id} – ${item.name}`);
  console.log(`  Query:   ${query}`);
  if (!result) {
    console.log('  Status:  not_found');
    return;
  }
  console.log(`  Datei:   ${result.title}`);
  console.log(`  Quelle:  ${result.sourceUrl || 'unbekannt'}`);
  console.log(`  Bild:    ${result.downloadUrl}`);
  console.log(`  Lizenz:  ${result.license}`);
  console.log(`  Autor:   ${result.artist || 'unbekannt'}`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  const data = await readJsonFile(DATA_FILE);
  const items = Array.isArray(data?.items) ? data.items : [];
  if (items.length === 0) {
    fail(`${relativePath(DATA_FILE)} enthält keine Einträge in items[].`);
  }

  const queries = await loadQueries();
  const manifest = options.dryRun ? {} : await loadManifest();

  const knownIds = new Set(items.map((item) => item.id));
  if (options.only) {
    for (const id of options.only) {
      if (!knownIds.has(id)) {
        console.warn(`Warnung: --only enthält unbekannte ID: ${id}`);
      }
    }
  }

  const counts = {
    fetched: 0,
    cached: 0,
    exists: 0,
    not_found: 0,
    error: 0,
  };

  let processedMissing = 0;
  let limitReached = false;
  const seenOnly = new Set();

  for (const item of items) {
    if (options.only && !options.only.has(item.id)) {
      continue;
    }
    seenOnly.add(item.id);

    const query = queries[item.id] || item.name;
    const previous = manifest[item.id];

    const assetPath = path.join(ASSETS_DIR, `${item.id}.webp`);
    if (await fileExists(assetPath)) {
      const entry = baseEntry(item, query, previous);
      entry.status = 'exists';
      entry.localFile = relativePath(assetPath);
      if (!options.dryRun) {
        manifest[item.id] = entry;
      }
      counts.exists += 1;
      console.log(`= ${item.id}: exists – übersprungen (${entry.localFile})`);
      continue;
    }

    const rawFiles = await findRawFiles(item.id);
    if (rawFiles.length > 0 && !options.force) {
      const entry = baseEntry(item, query, previous);
      entry.status = 'cached';
      entry.localFile = `tmp/raw-images/${rawFiles[0]}`;
      if (!options.dryRun) {
        manifest[item.id] = entry;
      }
      counts.cached += 1;
      console.log(`= ${item.id}: cached – übersprungen (${entry.localFile})`);
      continue;
    }

    if (limitReached) {
      continue;
    }
    processedMissing += 1;

    if (options.dryRun) {
      try {
        const result = await searchImage(query);
        printDryRun(item, query, result);
        counts[result ? 'fetched' : 'not_found'] += 1;
      } catch (error) {
        counts.error += 1;
        console.error(`x ${item.id}: error – ${error.message}`);
      }
      if (options.limit !== null && processedMissing >= options.limit) {
        limitReached = true;
      }
      continue;
    }

    try {
      const result = await searchImage(query);
      if (!result) {
        manifest[item.id] = emptySourceEntry(item, query, 'not_found');
        counts.not_found += 1;
        console.log(
          `! ${item.id}: not_found – kein passendes Bild für "${query}"`,
        );
      } else {
        const download = await downloadImage(result.downloadUrl, result.mime);

        await mkdir(RAW_DIR, { recursive: true });
        for (const oldName of await findRawFiles(item.id)) {
          await rm(path.join(RAW_DIR, oldName), { force: true });
        }

        const localName = `${item.id}.${download.ext}`;
        const rawPath = path.join(RAW_DIR, localName);
        await writeFile(rawPath, download.buffer);

        manifest[item.id] = {
          id: item.id,
          name: item.name,
          query,
          status: 'fetched',
          localFile: relativePath(rawPath),
          sourceUrl: result.sourceUrl,
          license: result.license,
          artist: result.artist || null,
        };
        counts.fetched += 1;
        console.log(
          `+ ${item.id}: fetched – ${localName} (${result.license}${
            result.artist ? `, ${result.artist}` : ''
          })`,
        );
      }
    } catch (error) {
      manifest[item.id] = {
        ...emptySourceEntry(item, query, 'error'),
        error: error.message,
      };
      counts.error += 1;
      console.error(`x ${item.id}: error – ${error.message}`);
    }

    if (options.limit !== null && processedMissing >= options.limit) {
      limitReached = true;
    }
  }

  if (options.only) {
    for (const id of options.only) {
      if (knownIds.has(id) && !seenOnly.has(id)) {
        console.warn(`Warnung: ID nicht verarbeitet: ${id}`);
      }
    }
  }

  if (!options.dryRun) {
    await writeManifest(manifest);
  }

  const summary =
    `fetched=${counts.fetched}, cached=${counts.cached}, exists=${counts.exists}, ` +
    `not_found=${counts.not_found}, error=${counts.error}`;
  if (options.dryRun) {
    console.log(
      `Dry-Run abgeschlossen (${summary}). Keine Dateien geschrieben.`,
    );
  } else {
    console.log(
      `Fertig (${summary}). Manifest: ${relativePath(MANIFEST_FILE)}`,
    );
  }

  if (counts.error > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`Fehler: ${error.message}`);
  process.exit(1);
});

'use strict';

// Category configuration: categories are listed in data/categories/manifest.json.
const CATEGORY_MANIFEST_URL = 'data/categories/manifest.json';
const CATEGORY_STORAGE_KEY = 'no-takebacks:category';

const SLOT_COUNT = 10;
const CLASSIC_MIN = 3;
const CLASSIC_MAX = 4;
const TIERS = new Set(['classic', 'staple', 'wildcard']);
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const SEED_MAX_LENGTH = 32;
const SEED_LENGTH = 7;
const SEED_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const COPY_LINK_LABEL = 'Gleichen Kartensatz teilen';

const DRAG_THRESHOLD = 8;
const AUTO_SCROLL_EDGE = 90;
const AUTO_SCROLL_MAX = 16;

const EXPORT_WIDTH = 1080;
const EXPORT_HEIGHT = 1920;
const EXPORT_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

const state = {
  manifest: null,
  categories: [],
  categoryEntry: null,
  category: null,
  itemById: new Map(),
  seed: '',
  deck: [],
  currentIndex: 0,
  placed: new Map(),
  selectedId: null,
  completed: false,
  exportBusy: false,
  eventsBound: false,
};

let dom = null;
let activeGesture = null;
let suppressClickUntil = 0;
let copyFeedbackTimer = 0;
const invalidTimers = new WeakMap();

/* Data loading and validation */

function isSafeRelativePath(value) {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (value !== value.trim()) return false;
  if (value.startsWith('/') || value.includes('\\')) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return false;
  if (value.split('/').some((segment) => segment === '..')) return false;
  return true;
}

function validateCategory(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Die Kategorie-Daten sind ungültig.');
  }
  if (typeof data.id !== 'string' || !SLUG_PATTERN.test(data.id)) {
    throw new Error('Die Kategorie hat keine gültige "id".');
  }
  if (typeof data.name !== 'string' || !data.name.trim()) {
    throw new Error('Die Kategorie hat keinen gültigen "name".');
  }
  if (!Array.isArray(data.items)) {
    throw new Error('Die Kategorie enthält keine Liste "items".');
  }
  if (data.items.length < SLOT_COUNT) {
    throw new Error(
      `Für einen Draft werden mindestens ${SLOT_COUNT} Gerichte benötigt (gefunden: ${data.items.length}).`,
    );
  }

  const seenIds = new Set();
  const duplicates = new Set();

  data.items.forEach((item, index) => {
    const label = `Gericht #${index + 1}`;

    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`${label} ist ungültig.`);
    }
    if (typeof item.id !== 'string' || !SLUG_PATTERN.test(item.id)) {
      throw new Error(`${label}: Feld "id" fehlt oder ist kein gültiger Slug.`);
    }
    if (seenIds.has(item.id)) duplicates.add(item.id);
    seenIds.add(item.id);

    if (typeof item.name !== 'string' || !item.name.trim()) {
      throw new Error(`Gericht "${item.id}": Feld "name" fehlt oder ist leer.`);
    }
    if (!isSafeRelativePath(item.image)) {
      throw new Error(
        `Gericht "${item.id}": "image" muss ein relativer Pfad ohne führenden Slash oder Protokoll sein.`,
      );
    }
    if (item.tier !== undefined && !TIERS.has(item.tier)) {
      throw new Error(
        `Gericht "${item.id}": ungültiges "tier" (${String(item.tier)}). Erlaubt: classic, staple, wildcard.`,
      );
    }
  });

  if (duplicates.size > 0) {
    throw new Error(`Doppelte Gerichts-IDs gefunden: ${Array.from(duplicates).join(', ')}.`);
  }
}

function normalizeCategoryData(raw, entry) {
  const assetDir =
    typeof entry.assetDir === 'string' && entry.assetDir.trim()
      ? entry.assetDir.trim().replace(/\/+$/, '')
      : `assets/${entry.id}`;
  if (!isSafeRelativePath(assetDir)) {
    throw new Error(`Kategorie "${entry.id}": ungültiger assetDir "${assetDir}".`);
  }
  const rawItems = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray(raw.items)
      ? raw.items
      : null;

  if (!rawItems) {
    throw new Error('Die Kategorie enthält keine Liste "items".');
  }

  const base = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const items = rawItems.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const missingImage = item.image === undefined || item.image === null || item.image === '';
    if (!missingImage) return item;
    if (typeof item.id !== 'string' || !SLUG_PATTERN.test(item.id)) {
      throw new Error('Ein Gericht hat keine gültige "id" für den Standard-Bildpfad.');
    }
    const image = `${assetDir}/${item.id}.webp`;
    if (!isSafeRelativePath(image)) {
      throw new Error(`Gericht "${item.id}": Standard-Bildpfad ist unsicher.`);
    }
    return { ...item, image };
  });

  const name =
    (typeof base.name === 'string' && base.name.trim() && base.name) ||
    (typeof base.title === 'string' && base.title.trim() && base.title) ||
    entry.name ||
    entry.id;

  return {
    ...base,
    id: typeof base.id === 'string' && base.id.trim() ? base.id : entry.id,
    name,
    items,
  };
}

function getManifestEntries(manifest) {
  if (Array.isArray(manifest)) return manifest;
  if (!manifest || typeof manifest !== 'object') return [];
  return Array.isArray(manifest.categories) ? manifest.categories : [];
}

function normalizeManifestEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const id = typeof entry.id === 'string' ? entry.id.trim() : '';
  if (!id) return null;
  if (!SLUG_PATTERN.test(id)) {
    console.warn(`Kategorie-Eintrag mit ungültiger id "${id}" übersprungen.`);
    return null;
  }

  const entryName = typeof entry.name === 'string' ? entry.name.trim() : '';
  const entryTitle = typeof entry.title === 'string' ? entry.title.trim() : '';
  const name = entryName || entryTitle || id;
  const rawDataFile = typeof entry.dataFile === 'string' ? entry.dataFile.trim() : '';
  if (rawDataFile && !isSafeRelativePath(rawDataFile)) {
    console.warn(`Kategorie ${id}: ungültiger dataFile "${rawDataFile}" – Kategorie deaktiviert.`);
  }
  const dataFile = isSafeRelativePath(rawDataFile) ? rawDataFile : '';
  const assetDir =
    typeof entry.assetDir === 'string' && entry.assetDir.trim()
      ? entry.assetDir.trim()
      : `assets/${id}`;
  if (!isSafeRelativePath(assetDir)) {
    console.warn(`Kategorie ${id}: ungültiger assetDir "${assetDir}" – Eintrag ignoriert.`);
    return null;
  }

  return {
    id,
    name,
    dataFile,
    assetDir,
    listed: entry.available !== false && Boolean(dataFile),
    available: false,
    category: null,
  };
}

async function loadManifest() {
  let response;
  try {
    response = await fetch(CATEGORY_MANIFEST_URL, { cache: 'no-store' });
  } catch {
    throw new Error(
      'Die Kategorie-Übersicht konnte nicht geladen werden. Bitte die App über einen lokalen Webserver oder GitHub Pages öffnen.',
    );
  }

  if (!response.ok) {
    throw new Error(
      `Die Kategorie-Übersicht konnte nicht geladen werden (HTTP ${response.status}).`,
    );
  }

  let manifest;
  try {
    manifest = await response.json();
  } catch {
    throw new Error('Die Kategorie-Übersicht ist ungültig (kein gültiges JSON).');
  }

  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Die Kategorie-Übersicht ist ungültig.');
  }

  return manifest;
}

async function probeCategory(entry) {
  if (!entry.listed || !entry.dataFile) return entry;

  try {
    const response = await fetch(entry.dataFile, { cache: 'no-store' });
    if (!response.ok) return entry;
    const raw = await response.json();
    const category = normalizeCategoryData(raw, entry);
    validateCategory(category);
    return { ...entry, name: category.name, available: true, category };
  } catch (error) {
    console.warn(`Kategorie ${entry.id} konnte nicht geladen werden:`, error);
    return entry;
  }
}

function parseCategoryFromHash(hash) {
  const rawHash = String(hash || '')
    .replace(/^#/, '')
    .replace(/^\?/, '');
  if (!rawHash) return null;
  try {
    const params = new URLSearchParams(rawHash);
    const value = params.get('cat');
    return value && SLUG_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

function readStoredCategory() {
  try {
    const value = window.localStorage.getItem(CATEGORY_STORAGE_KEY);
    return value && SLUG_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

function storeCategory(categoryId) {
  if (typeof categoryId !== 'string' || !SLUG_PATTERN.test(categoryId)) return;
  try {
    window.localStorage.setItem(CATEGORY_STORAGE_KEY, categoryId);
  } catch {
    // Storage can be unavailable (private mode, file://, etc.).
  }
}

function resolveInitialCategory(categories, manifest) {
  const available = categories.filter((entry) => entry.available);
  const candidates = [
    parseCategoryFromHash(window.location.hash),
    readStoredCategory(),
    manifest && typeof manifest.defaultCategory === 'string' ? manifest.defaultCategory : null,
  ];

  for (const categoryId of candidates) {
    if (!categoryId) continue;
    const match = available.find((entry) => entry.id === categoryId);
    if (match) return match;
  }

  return available[0] || null;
}

function updateCategoryHash(categoryId) {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  params.set('cat', categoryId);
  const hash = `#${params.toString()}`;
  if (window.location.hash === hash) return;
  try {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}${hash}`,
    );
  } catch {
    window.location.hash = hash;
  }
}

function renderCategorySelect(categories, selectedId) {
  if (!dom.categorySelect) return;

  if (categories.length === 0) {
    const option = document.createElement('option');
    option.textContent = 'Keine Kategorien verfügbar';
    option.disabled = true;
    option.selected = true;
    dom.categorySelect.replaceChildren(option);
    dom.categorySelect.disabled = true;
    return;
  }

  dom.categorySelect.disabled = false;
  const options = categories.map((entry) => {
    const option = document.createElement('option');
    option.value = entry.id;
    option.textContent = entry.available ? entry.name : `${entry.name} (bald)`;
    option.disabled = !entry.available;
    if (entry.id === selectedId) option.selected = true;
    return option;
  });

  dom.categorySelect.replaceChildren(...options);
  if (selectedId) dom.categorySelect.value = selectedId;
}

/* Seed handling and deterministic randomness */

function sanitizeSeed(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleaned || cleaned.length > SEED_MAX_LENGTH) return null;
  return SLUG_PATTERN.test(cleaned) ? cleaned : null;
}

function parseSeedFromHash(hash) {
  const rawHash = String(hash || '').replace(/^#/, '');
  if (!rawHash) return null;
  try {
    const params = new URLSearchParams(rawHash);
    return sanitizeSeed(params.get('seed'));
  } catch {
    return null;
  }
}

function generateSeed() {
  let seed = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const values = new Uint32Array(SEED_LENGTH);
    crypto.getRandomValues(values);
    for (let i = 0; i < SEED_LENGTH; i += 1) {
      seed += SEED_ALPHABET[values[i] % SEED_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < SEED_LENGTH; i += 1) {
      seed += SEED_ALPHABET[Math.floor(Math.random() * SEED_ALPHABET.length)];
    }
  }
  return seed;
}

function hashSeed(seed) {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRng(seed) {
  let value = hashSeed(seed);
  return function next() {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function updateSeedHash(seed) {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  params.set('seed', seed);
  const hash = `#${params.toString()}`;
  if (window.location.hash === hash) return;
  try {
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}${hash}`,
    );
  } catch {
    window.location.hash = hash;
  }
}

function updateSeedDisplay() {
  if (!dom) return;
  const label = `Seed: #${state.seed}`;
  if (dom.seedLabel) {
    dom.seedLabel.textContent = label;
    dom.seedLabel.hidden = false;
  }
  if (dom.resultSeed) {
    dom.resultSeed.textContent = label;
    dom.resultSeed.hidden = false;
  }
}

function applySeed(seed) {
  state.seed = seed;
  updateSeedHash(seed);
  updateSeedDisplay();
}

function resolveInitialSeed() {
  return parseSeedFromHash(window.location.hash) || generateSeed();
}

/* Draft drawing */

function shuffleInPlace(list, random) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function tierOf(item) {
  return item.tier || 'staple';
}

function drawRound(items, random) {
  const classics = shuffleInPlace(
    items.filter((item) => tierOf(item) === 'classic'),
    random,
  );
  const others = shuffleInPlace(
    items.filter((item) => tierOf(item) !== 'classic'),
    random,
  );

  const wantedClassic =
    CLASSIC_MIN + Math.floor(random() * (CLASSIC_MAX - CLASSIC_MIN + 1));
  const classicCount = Math.min(wantedClassic, classics.length, SLOT_COUNT);
  const otherCount = SLOT_COUNT - classicCount;

  const chosen = classics.slice(0, classicCount);
  chosen.push(...others.slice(0, otherCount));

  if (chosen.length < SLOT_COUNT) {
    const chosenIds = new Set(chosen.map((item) => item.id));
    const fallback = shuffleInPlace(
      items.filter((item) => !chosenIds.has(item.id)),
      random,
    );
    chosen.push(...fallback.slice(0, SLOT_COUNT - chosen.length));
  }

  // Final Fisher-Yates shuffle for the pool order.
  return shuffleInPlace(chosen, random);
}

/* Rendering */

function createFallback() {
  const fallback = document.createElement('span');
  fallback.className = 'card-fallback';
  fallback.setAttribute('aria-hidden', 'true');
  fallback.textContent = '🥔';
  return fallback;
}

function createMedia(item) {
  const media = document.createElement('span');
  media.className = 'card-media';

  const image = document.createElement('img');
  image.alt = item.name;
  image.decoding = 'async';
  image.draggable = false;
  image.addEventListener(
    'error',
    () => {
      image.hidden = true;
    },
    { once: true },
  );
  image.src = item.image;

  media.append(createFallback(), image);
  return media;
}

function createCardElement(item, interactive) {
  const card = document.createElement(interactive ? 'button' : 'span');
  card.className = interactive ? 'card card--pool' : 'card card--placed';
  card.dataset.itemId = item.id;

  if (interactive) {
    card.type = 'button';
    card.setAttribute('aria-label', item.name);
    card.setAttribute('aria-pressed', String(state.selectedId === item.id));
  }

  const name = document.createElement('span');
  name.className = 'card-name';
  name.textContent = item.name;

  card.append(createMedia(item), name);
  return card;
}

function updateSlotLabel(slot, index, item) {
  const selected = Boolean(item && item.id === state.selectedId);
  slot.setAttribute(
    'aria-label',
    item
      ? `Rang ${index + 1}, belegt mit ${item.name}${selected ? ', ausgewählt' : ''}`
      : `Rang ${index + 1}, frei`,
  );
}

function buildQuickSlots() {
  const buttons = [];
  for (let index = 0; index < SLOT_COUNT; index += 1) {
    const button = document.createElement('button');
    button.className = 'quick-slot';
    button.type = 'button';
    button.dataset.slot = String(index);
    button.setAttribute('aria-label', `Rang ${index + 1}, frei`);

    const thumb = document.createElement('span');
    thumb.className = 'quick-slot-thumb';
    thumb.setAttribute('aria-hidden', 'true');

    const rank = document.createElement('span');
    rank.className = 'quick-slot-rank';
    rank.setAttribute('aria-hidden', 'true');
    rank.textContent = String(index + 1);

    button.append(thumb, rank);
    buttons.push(button);
  }

  dom.quickSlots.replaceChildren(...buttons);
  dom.quickSlotButtons = buttons;
}

function updateSelectionClasses() {
  dom.pool.querySelectorAll('.card[data-item-id]').forEach((card) => {
    const selected = card.dataset.itemId === state.selectedId;
    card.classList.toggle('is-selected', selected);
    card.setAttribute('aria-pressed', String(selected));
  });

  dom.slotButtons.forEach((slot, index) => {
    const itemId = state.placed.get(index);
    const item = itemId ? state.itemById.get(itemId) : null;
    const selected = Boolean(item && item.id === state.selectedId);

    slot.classList.toggle('is-selected', selected);
    const card = slot.querySelector('.card[data-item-id]');
    if (card) card.classList.toggle('is-selected', selected);
    updateSlotLabel(slot, index, item);
  });

  dom.quickSlotButtons.forEach((slot, index) => {
    const itemId = state.placed.get(index);
    const item = itemId ? state.itemById.get(itemId) : null;
    const selected = Boolean(item && item.id === state.selectedId);

    slot.classList.toggle('is-selected', selected);
    updateSlotLabel(slot, index, item);
  });
}

function getCurrentItem() {
  if (state.completed) return null;
  const id = state.deck[state.currentIndex];
  return id ? state.itemById.get(id) || null : null;
}

function renderPool() {
  dom.pool.replaceChildren();

  const currentItem = getCurrentItem();
  if (currentItem) dom.pool.append(createCardElement(currentItem, true));
}

function renderSlots() {
  dom.slotButtons.forEach((slot, index) => {
    const itemId = state.placed.get(index);
    const item = itemId ? state.itemById.get(itemId) : null;

    slot.classList.toggle('is-filled', Boolean(item));
    slot.classList.remove('is-drop-target', 'is-invalid');

    const body = slot.querySelector('.slot-body');
    body.replaceChildren(item ? createCardElement(item, false) : '');
  });

  updateSelectionClasses();
}

function renderQuickSlots() {
  dom.quickSlotButtons.forEach((button, index) => {
    const itemId = state.placed.get(index);
    const item = itemId ? state.itemById.get(itemId) : null;

    button.classList.toggle('is-filled', Boolean(item));
    button.classList.remove('is-drop-target', 'is-invalid');

    const thumb = button.querySelector('.quick-slot-thumb');
    if (item) {
      const media = createMedia(item);
      media.classList.add('quick-slot-media');
      thumb.replaceChildren(media);
    } else {
      thumb.replaceChildren();
    }
  });
}

function updateProgress() {
  const cardNumber = Math.min(state.currentIndex + 1, SLOT_COUNT);
  dom.progressText.textContent = `Karte ${cardNumber} von ${SLOT_COUNT} · ${state.placed.size} / ${SLOT_COUNT} belegt`;
}

function renderDraft() {
  renderPool();
  renderSlots();
  renderQuickSlots();
  updateProgress();
}

function announce(message) {
  dom.status.textContent = message;
}

/* Draft interactions */

function cancelActiveGesture() {
  if (!activeGesture) return;
  const gesture = activeGesture;
  activeGesture = null;

  if (gesture.scrollFrame) cancelAnimationFrame(gesture.scrollFrame);
  if (gesture.ghost) gesture.ghost.remove();
  if (gesture.sourceCard) gesture.sourceCard.classList.remove('is-dragging');
  if (dom) {
    dom.slots.classList.remove('is-dragging');
    dom.quickSlots.classList.remove('is-dragging');
    dom.slotButtons.forEach((slot) => slot.classList.remove('is-drop-target'));
    dom.quickSlotButtons.forEach((slot) => slot.classList.remove('is-drop-target'));
  }
  if (gesture.sourceCard) {
    try {
      gesture.sourceCard.releasePointerCapture(gesture.pointerId);
    } catch {
      // Ignore if capture was never established.
    }
  }
}

function resetDraftState() {
  cancelActiveGesture();
  state.category = null;
  state.categoryEntry = null;
  state.itemById = new Map();
  state.deck = [];
  state.currentIndex = 0;
  state.placed = new Map();
  state.selectedId = null;
  state.completed = false;

  if (dom) {
    dom.pool.replaceChildren();
    dom.results.replaceChildren();
    dom.resultCategory.textContent = '';
    dom.resultScreen.hidden = true;
    dom.draftScreen.hidden = true;
    dom.exportStatus.textContent = '';
    dom.categoryLabel.textContent = '';
  }
}

function getOccupant(index) {
  return state.placed.get(index) ?? null;
}

function setSelected(itemId) {
  state.selectedId = itemId;
  updateSelectionClasses();
}

function flashInvalid(slot) {
  if (!slot) return;
  clearTimeout(invalidTimers.get(slot));
  slot.classList.remove('is-invalid');
  void slot.offsetWidth;
  slot.classList.add('is-invalid');
  const timer = setTimeout(() => {
    slot.classList.remove('is-invalid');
    invalidTimers.delete(slot);
  }, 320);
  invalidTimers.set(slot, timer);
}

function placeItem(itemId, slotIndex) {
  if (
    state.completed ||
    !state.itemById.has(itemId) ||
    !Number.isInteger(slotIndex) ||
    slotIndex < 0 ||
    slotIndex >= SLOT_COUNT
  ) {
    return false;
  }

  const occupant = getOccupant(slotIndex);
  if (occupant && occupant !== itemId) return false;
  if (occupant === itemId) return true;

  const currentItem = getCurrentItem();

  // Placed cards are fixed; only the current pool card may be assigned.
  if (!currentItem || currentItem.id !== itemId) return false;

  state.placed.set(slotIndex, itemId);
  state.selectedId = null;

  state.currentIndex += 1;
  if (state.currentIndex >= state.deck.length) {
    finishRound();
  } else {
    renderDraft();
  }

  return true;
}

function handleCardClick(itemId) {
  const item = state.itemById.get(itemId);
  if (!item) return;

  if (state.selectedId === itemId) {
    setSelected(null);
    announce('Auswahl aufgehoben.');
    return;
  }

  setSelected(itemId);
  announce(`${item.name} ausgewählt. Tippe auf einen freien Rang.`);
}

function handleSlotClick(slotIndex, slot) {
  const occupant = getOccupant(slotIndex);

  if (occupant) {
    const placedItem = state.itemById.get(occupant);

    if (state.selectedId === occupant) {
      setSelected(null);
      announce('Auswahl aufgehoben.');
    } else if (state.selectedId) {
      flashInvalid(slot);
      announce('Dieser Rang ist bereits belegt. Bitte wähle einen freien Rang.');
    } else if (placedItem) {
      announce(`${placedItem.name} bleibt auf Rang ${slotIndex + 1} fixiert.`);
    }
    return;
  }

  if (!state.selectedId) {
    announce('Wähle zuerst eine Karte aus.');
    return;
  }

  const selectedId = state.selectedId;
  const selectedItem = state.itemById.get(selectedId);

  if (placeItem(selectedId, slotIndex)) {
    if (!state.completed && selectedItem) {
      announce(`${selectedItem.name} ist auf Rang ${slotIndex + 1}.`);
    }
  } else {
    flashInvalid(slot);
    announce('Dieser Rang ist bereits belegt. Bitte wähle einen freien Rang.');
  }
}

function handleQuickSlotClick(slotIndex, slot) {
  if (!getOccupant(slotIndex) && !state.selectedId) {
    const currentItem = getCurrentItem();
    if (currentItem && placeItem(currentItem.id, slotIndex)) {
      if (!state.completed) {
        announce(`${currentItem.name} ist auf Rang ${slotIndex + 1}.`);
      }
      return;
    }
  }

  handleSlotClick(slotIndex, slot);
}

function handleClick(event) {
  if (performance.now() < suppressClickUntil) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }

  if (state.completed || !(event.target instanceof Element)) return;

  const poolCard = event.target.closest('#pool .card[data-item-id]');
  if (poolCard) {
    handleCardClick(poolCard.dataset.itemId);
    return;
  }

  const quickSlot = event.target.closest('#quick-slots .quick-slot');
  if (quickSlot) {
    handleQuickSlotClick(Number(quickSlot.dataset.slot), quickSlot);
    return;
  }

  const slot = event.target.closest('#slots .slot');
  if (slot) {
    handleSlotClick(Number(slot.dataset.slot), slot);
  }
}

/* Pointer drag and drop */

function slotFromPoint(x, y) {
  const element = document.elementFromPoint(x, y);
  return element ? element.closest('#slots .slot, #quick-slots .quick-slot') : null;
}

function beginDrag(gesture) {
  gesture.dragging = true;

  const rect = gesture.sourceCard.getBoundingClientRect();
  const ghost = gesture.sourceCard.cloneNode(true);
  ghost.classList.remove('is-selected');
  ghost.classList.add('drag-ghost');
  ghost.removeAttribute('data-item-id');
  ghost.removeAttribute('aria-pressed');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.tabIndex = -1;
  ghost.style.width = `${Math.round(rect.width)}px`;
  ghost.style.left = `${gesture.lastX}px`;
  ghost.style.top = `${gesture.lastY}px`;

  document.body.append(ghost);
  gesture.ghost = ghost;
  gesture.sourceCard.classList.add('is-dragging');
  dom.slots.classList.add('is-dragging');
  dom.quickSlots.classList.add('is-dragging');
}

function updateDropTarget(x, y) {
  dom.slotButtons.forEach((slot) => slot.classList.remove('is-drop-target'));
  dom.quickSlotButtons.forEach((slot) => slot.classList.remove('is-drop-target'));

  const slot = slotFromPoint(x, y);
  if (!slot) return;

  const slotIndex = Number(slot.dataset.slot);
  if (!getOccupant(slotIndex)) slot.classList.add('is-drop-target');
}

function autoScrollTick() {
  const gesture = activeGesture;
  if (!gesture || !gesture.dragging) return;

  gesture.scrollFrame = 0;
  const y = gesture.lastY;
  let delta = 0;

  if (y < AUTO_SCROLL_EDGE) {
    delta = -Math.ceil(((AUTO_SCROLL_EDGE - y) / AUTO_SCROLL_EDGE) * AUTO_SCROLL_MAX);
  } else if (y > window.innerHeight - AUTO_SCROLL_EDGE) {
    delta = Math.ceil(
      ((y - (window.innerHeight - AUTO_SCROLL_EDGE)) / AUTO_SCROLL_EDGE) * AUTO_SCROLL_MAX,
    );
  }

  if (delta === 0) return;

  const before = window.scrollY;
  window.scrollBy(0, delta);
  if (window.scrollY !== before) updateDropTarget(gesture.lastX, gesture.lastY);
  gesture.scrollFrame = requestAnimationFrame(autoScrollTick);
}

function updateAutoScroll(gesture) {
  if (gesture.scrollFrame) return;
  const y = gesture.lastY;
  if (y < AUTO_SCROLL_EDGE || y > window.innerHeight - AUTO_SCROLL_EDGE) {
    gesture.scrollFrame = requestAnimationFrame(autoScrollTick);
  }
}

function handlePointerDown(event) {
  if (state.completed || activeGesture) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (!(event.target instanceof Element)) return;

  const card = event.target.closest('#pool .card[data-item-id]');
  if (!card) return;

  activeGesture = {
    pointerId: event.pointerId,
    itemId: card.dataset.itemId,
    sourceCard: card,
    startX: event.clientX,
    startY: event.clientY,
    lastX: event.clientX,
    lastY: event.clientY,
    dragging: false,
    ghost: null,
    scrollFrame: 0,
  };

  try {
    card.setPointerCapture(event.pointerId);
  } catch {
    // Pointer capture is not available in every environment.
  }
}

function handlePointerMove(event) {
  const gesture = activeGesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return;

  if (!gesture.dragging) {
    const distance = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
    if (distance < DRAG_THRESHOLD) return;
    beginDrag(gesture);
  }

  event.preventDefault();
  gesture.lastX = event.clientX;
  gesture.lastY = event.clientY;

  if (gesture.ghost) {
    gesture.ghost.style.left = `${gesture.lastX}px`;
    gesture.ghost.style.top = `${gesture.lastY}px`;
  }

  updateDropTarget(gesture.lastX, gesture.lastY);
  updateAutoScroll(gesture);
}

function finishGesture(event, cancelled) {
  const gesture = activeGesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return;

  activeGesture = null;

  if (gesture.scrollFrame) cancelAnimationFrame(gesture.scrollFrame);
  if (gesture.ghost) gesture.ghost.remove();
  gesture.sourceCard.classList.remove('is-dragging');
  dom.slots.classList.remove('is-dragging');
  dom.quickSlots.classList.remove('is-dragging');
  dom.slotButtons.forEach((slot) => slot.classList.remove('is-drop-target'));
  dom.quickSlotButtons.forEach((slot) => slot.classList.remove('is-drop-target'));

  try {
    gesture.sourceCard.releasePointerCapture(gesture.pointerId);
  } catch {
    // Ignore if capture was never established.
  }

  if (!gesture.dragging) return;

  suppressClickUntil = performance.now() + 300;
  if (cancelled) return;

  const slot = slotFromPoint(event.clientX, event.clientY);
  if (!slot) return;

  const slotIndex = Number(slot.dataset.slot);
  const occupant = getOccupant(slotIndex);

  if (occupant === gesture.itemId) return;

  if (occupant) {
    flashInvalid(slot);
    announce('Dieser Rang ist bereits belegt. Bitte wähle einen freien Rang.');
    return;
  }

  const item = state.itemById.get(gesture.itemId);
  if (placeItem(gesture.itemId, slotIndex)) {
    if (!state.completed && item) {
      announce(`${item.name} ist auf Rang ${slotIndex + 1}.`);
    }
  }
}

function handlePointerUp(event) {
  finishGesture(event, false);
}

function handlePointerCancel(event) {
  finishGesture(event, true);
}

/* Result screen */

function createResultRow(item, index) {
  const row = document.createElement('li');
  row.className = 'result-row';
  if (index === 0) row.classList.add('is-first');

  const rank = document.createElement('span');
  rank.className = 'result-rank';
  rank.textContent = String(index + 1);

  const media = createMedia(item);
  media.classList.add('result-media');

  const name = document.createElement('span');
  name.className = 'result-name';
  name.textContent = item.name;

  row.append(rank, media, name);
  return row;
}

function finishRound() {
  state.completed = true;

  const orderedItems = [];
  for (let index = 0; index < SLOT_COUNT; index += 1) {
    const itemId = state.placed.get(index);
    const item = itemId ? state.itemById.get(itemId) : null;
    if (item) orderedItems.push(item);
  }

  dom.results.replaceChildren(...orderedItems.map((item, index) => createResultRow(item, index)));
  dom.resultCategory.textContent = state.category ? state.category.name : '';
  dom.exportStatus.textContent = '';
  dom.draftScreen.hidden = true;
  dom.resultScreen.hidden = false;
  updateSeedDisplay();

  announce('Alle 10 Ränge sind belegt. Deine Rangfolge ist fertig.');
  updateShareButton();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function startRound() {
  if (!state.category) return;
  if (!state.seed) applySeed(resolveInitialSeed());

  resetCopyFeedback();
  const random = createRng(state.seed);
  const roundItems = drawRound(state.category.items, random);
  state.deck = roundItems.map((item) => item.id);
  state.currentIndex = 0;
  state.placed = new Map();
  state.selectedId = null;
  state.completed = false;

  dom.status.classList.remove('is-error');
  dom.status.setAttribute('role', 'status');
  dom.results.replaceChildren();
  dom.exportStatus.textContent = '';
  dom.resultScreen.hidden = true;
  dom.draftScreen.hidden = false;

  setExportBusy(false);
  renderDraft();
  updateShareButton();
  updateSeedDisplay();
  const firstItem = getCurrentItem();
  announce(
    firstItem
      ? `${firstItem.name} ist aufgedeckt. Ordne die Karte einem freien Rang zu.`
      : 'Wähle eine Karte aus und ordne sie einem freien Rang zu.',
  );
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function startNewRound() {
  if (!state.category) return;
  let nextSeed = generateSeed();
  let attempts = 0;
  while (nextSeed === state.seed && attempts < 10) {
    nextSeed = generateSeed();
    attempts += 1;
  }
  applySeed(nextSeed);
  startRound();
}

function activateCategory(entry, category) {
  cancelActiveGesture();
  resetDraftState();
  state.categoryEntry = entry;
  state.category = category;
  state.itemById = new Map(category.items.map((item) => [item.id, item]));
  dom.categoryLabel.textContent = category.name;
  dom.categoryLabel.hidden = false;
  startRound();
}

function handleCategoryChange(event) {
  const categoryId = event.target.value;
  const entry = state.categories.find(
    (candidate) => candidate.id === categoryId && candidate.available && candidate.category,
  );
  if (!entry) {
    if (dom.categorySelect) dom.categorySelect.value = state.category ? state.category.id : '';
    return;
  }

  if (dom.categorySelect) dom.categorySelect.removeAttribute('aria-invalid');
  storeCategory(entry.id);
  updateCategoryHash(entry.id);
  activateCategory(entry, entry.category);
}

/* Canvas PNG export */

function getOrderedItems() {
  const items = [];
  for (let index = 0; index < SLOT_COUNT; index += 1) {
    const itemId = state.placed.get(index);
    const item = itemId ? state.itemById.get(itemId) : null;
    if (item) items.push(item);
  }
  return items;
}

function loadExportImage(source) {
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const timer = setTimeout(() => finish(null), 8000);

    function finish(value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    }

    image.decoding = 'async';
    image.onload = () => finish(image.naturalWidth > 0 && image.naturalHeight > 0 ? image : null);
    image.onerror = () => finish(null);
    image.src = source;
  });
}

function roundRectPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function drawPlaceholder(ctx, x, y, width, height) {
  const gradient = ctx.createLinearGradient(x, y, x + width, y + height);
  gradient.addColorStop(0, '#f3dfbd');
  gradient.addColorStop(1, '#dcb273');
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);

  ctx.save();
  ctx.translate(x + width / 2, y + height / 2);
  ctx.rotate(-0.18);
  ctx.fillStyle = '#a9743a';
  ctx.beginPath();
  ctx.ellipse(0, 0, width * 0.28, height * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#7a4f22';
  const eyes = [
    [-0.08, -0.1],
    [0.09, 0.02],
    [-0.03, 0.13],
  ];
  eyes.forEach(([eyeX, eyeY]) => {
    ctx.beginPath();
    ctx.ellipse(
      eyeX * width,
      eyeY * height,
      width * 0.024,
      height * 0.032,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  });
  ctx.restore();
}

function drawImageCover(ctx, image, x, y, width, height, radius) {
  ctx.save();
  roundRectPath(ctx, x, y, width, height, radius);
  ctx.clip();

  if (!image) {
    drawPlaceholder(ctx, x, y, width, height);
    ctx.restore();
    return;
  }

  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = (image.naturalWidth - sourceWidth) / 2;
  const sourceY = (image.naturalHeight - sourceHeight) / 2;

  ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
  ctx.restore();
}

function wrapText(ctx, text, maxWidth, maxLines) {
  const words = String(text)
    .split(/\s+/)
    .filter(Boolean);
  const lines = [];
  let line = '';

  words.forEach((word) => {
    const candidate = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  });
  if (line) lines.push(line);

  const fitted = [];
  lines.forEach((sourceLine) => {
    if (ctx.measureText(sourceLine).width <= maxWidth) {
      fitted.push(sourceLine);
      return;
    }

    let chunk = '';
    for (const char of sourceLine) {
      if (chunk && ctx.measureText(chunk + char).width > maxWidth) {
        fitted.push(chunk);
        chunk = char;
      } else {
        chunk += char;
      }
    }
    if (chunk) fitted.push(chunk);
  });

  if (fitted.length <= maxLines) return fitted;

  const visible = fitted.slice(0, maxLines);
  let last = visible[maxLines - 1];
  const ellipsis = '…';
  while (last && ctx.measureText(last + ellipsis).width > maxWidth) {
    last = last.slice(0, -1);
  }
  visible[maxLines - 1] = `${last.trimEnd()}${ellipsis}`;
  return visible;
}

function drawExportCanvas(canvas, category, items, images) {
  canvas.width = EXPORT_WIDTH;
  canvas.height = EXPORT_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D wird von diesem Browser nicht unterstützt.');

  ctx.clearRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);
  ctx.fillStyle = '#f8f1e4';
  ctx.fillRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);

  ctx.fillStyle = '#f0dfc4';
  ctx.beginPath();
  ctx.arc(EXPORT_WIDTH - 30, 50, 220, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(20, EXPORT_HEIGHT - 20, 240, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2d1e12';
  ctx.font = `800 82px ${EXPORT_FONT}`;
  ctx.fillText('NoTakebacks', 56, 120);

  ctx.fillStyle = '#7a5a3a';
  ctx.font = `600 38px ${EXPORT_FONT}`;
  ctx.fillText(category.name, 60, 172);

  ctx.strokeStyle = '#dcc6a6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(56, 204);
  ctx.lineTo(EXPORT_WIDTH - 56, 204);
  ctx.stroke();

  const listTop = 228;
  const rowGap = 10;
  const rowHeight = 154;
  const rowX = 56;
  const rowWidth = EXPORT_WIDTH - 112;

  items.forEach((item, index) => {
    const rowY = listTop + index * (rowHeight + rowGap);
    const centerY = rowY + rowHeight / 2;

    ctx.save();
    ctx.fillStyle = '#fffdf8';
    roundRectPath(ctx, rowX, rowY, rowWidth, rowHeight, 22);
    ctx.fill();
    ctx.strokeStyle = index === 0 ? '#d07a1f' : '#e8d8c0';
    ctx.lineWidth = index === 0 ? 4 : 2;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = index === 0 ? '#c96a14' : '#2d1e12';
    ctx.font = `800 56px ${EXPORT_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(index + 1), rowX + 56, centerY + 3);

    const imageX = rowX + 114;
    const imageY = rowY + 21;
    const imageWidth = 180;
    const imageHeight = 112;
    drawImageCover(ctx, images[index], imageX, imageY, imageWidth, imageHeight, 14);

    const nameX = imageX + imageWidth + 28;
    const nameMaxWidth = rowX + rowWidth - 28 - nameX;
    ctx.fillStyle = '#2d1e12';
    ctx.font = `700 38px ${EXPORT_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    const lines = wrapText(ctx, item.name, nameMaxWidth, 2);
    const lineHeight = 46;
    let textY = centerY - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((lineText) => {
      ctx.fillText(lineText, nameX, textY);
      textY += lineHeight;
    });
  });

  ctx.fillStyle = '#8a6a4a';
  ctx.font = `500 24px ${EXPORT_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Blind-Draft-Ranking', EXPORT_WIDTH / 2, 1896);
}

async function renderExportBlob() {
  const items = getOrderedItems();
  if (items.length !== SLOT_COUNT) {
    throw new Error('Es fehlen noch Gerichte für den Export.');
  }

  const images = await Promise.all(items.map((item) => loadExportImage(item.image)));
  drawExportCanvas(dom.canvas, state.category, items, images);

  return new Promise((resolve, reject) => {
    try {
      dom.canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Das PNG konnte nicht erstellt werden.'));
      }, 'image/png');
    } catch (error) {
      reject(error);
    }
  });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function supportsFileShare() {
  if (
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File !== 'function'
  ) {
    return false;
  }

  try {
    const probe = new File(['no-takebacks'], 'notakebacks-test.png', { type: 'image/png' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

function updateShareButton() {
  dom.shareBtn.hidden = !supportsFileShare();
}

function setExportBusy(busy) {
  state.exportBusy = busy;
  dom.exportBtn.disabled = busy;
  dom.shareBtn.disabled = busy;
  dom.copyLinkBtn.disabled = busy;
  dom.restartBtn.disabled = busy;
  dom.exportBtn.textContent = busy ? 'PNG wird erstellt …' : 'Als PNG speichern';
}

function resetCopyFeedback() {
  window.clearTimeout(copyFeedbackTimer);
  copyFeedbackTimer = 0;
  if (dom && dom.copyLinkBtn) {
    dom.copyLinkBtn.textContent = COPY_LINK_LABEL;
    dom.copyLinkBtn.classList.remove('is-copied');
  }
}

function showCopyFeedback(message) {
  if (!dom || !dom.copyLinkBtn) return;
  window.clearTimeout(copyFeedbackTimer);
  dom.copyLinkBtn.textContent = message;
  dom.copyLinkBtn.classList.add('is-copied');
  dom.exportStatus.textContent = message;
  copyFeedbackTimer = window.setTimeout(() => {
    copyFeedbackTimer = 0;
    dom.copyLinkBtn.textContent = COPY_LINK_LABEL;
    dom.copyLinkBtn.classList.remove('is-copied');
    if (dom.exportStatus.textContent === message) dom.exportStatus.textContent = '';
  }, 2000);
}

function getShareUrl() {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  params.set('seed', state.seed);
  if (state.category?.id) params.set('cat', state.category.id);
  const hash = `#${params.toString()}`;
  try {
    const url = new URL(window.location.href);
    url.hash = hash;
    return url.toString();
  } catch {
    return `${window.location.href.split('#')[0]}${hash}`;
  }
}

async function copyText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to a temporary input field below.
    }
  }

  const input = document.createElement('textarea');
  input.value = text;
  input.setAttribute('readonly', '');
  input.style.position = 'fixed';
  input.style.top = '-1000px';
  input.style.opacity = '0';
  document.body.append(input);
  input.focus();
  input.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  input.remove();

  if (copied) return true;
  window.prompt('Link zum Kopieren:', text);
  return false;
}

async function handleCopyLinkClick() {
  if (!state.seed) return;
  const url = getShareUrl();
  const copied = await copyText(url);
  showCopyFeedback(copied ? 'Link kopiert!' : 'Link zum Kopieren angezeigt');
}

async function handleExportClick() {
  if (state.exportBusy || !state.completed || !state.category) return;

  setExportBusy(true);
  dom.exportStatus.textContent = 'PNG wird erstellt …';

  try {
    const blob = await renderExportBlob();
    downloadBlob(blob, `notakebacks-${state.category.id}.png`);
    dom.exportStatus.textContent = 'PNG wurde gespeichert.';
  } catch (error) {
    console.error(error);
    dom.exportStatus.textContent = 'Das PNG konnte nicht erstellt werden. Bitte erneut versuchen.';
  } finally {
    setExportBusy(false);
  }
}

async function handleShareClick() {
  if (state.exportBusy || !state.completed || !state.category) return;

  setExportBusy(true);
  dom.exportStatus.textContent = 'PNG wird erstellt …';

  try {
    const blob = await renderExportBlob();
    const filename = `notakebacks-${state.category.id}.png`;
    const file = new File([blob], filename, { type: 'image/png' });

    if (
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        files: [file],
        title: 'NoTakebacks',
        text: `${state.category.name} – meine Top 10`,
      });
      dom.exportStatus.textContent = 'Ergebnis geteilt.';
    } else {
      downloadBlob(blob, filename);
      dom.exportStatus.textContent = 'Teilen wird nicht unterstützt – PNG wurde gespeichert.';
    }
  } catch (error) {
    if (error && error.name === 'AbortError') {
      dom.exportStatus.textContent = '';
    } else {
      console.error(error);
      dom.exportStatus.textContent = 'Teilen ist fehlgeschlagen. Bitte speichere das PNG.';
    }
  } finally {
    setExportBusy(false);
  }
}

/* Startup */

function cacheDom() {
  dom = {
    app: document.getElementById('app'),
    status: document.getElementById('status'),
    categoryLabel: document.getElementById('category-label'),
    categorySelect: document.getElementById('category-select'),
    seedLabel: document.getElementById('seed-label'),
    resultSeed: document.getElementById('result-seed'),
    draftScreen: document.getElementById('draft-screen'),
    resultScreen: document.getElementById('result-screen'),
    pool: document.getElementById('pool'),
    quickSlots: document.getElementById('quick-slots'),
    quickSlotButtons: [],
    slots: document.getElementById('slots'),
    slotButtons: Array.from(document.querySelectorAll('#slots .slot')),
    progressText: document.getElementById('progress-text'),
    results: document.getElementById('results'),
    resultCategory: document.getElementById('result-category'),
    exportBtn: document.getElementById('export-btn'),
    shareBtn: document.getElementById('share-btn'),
    copyLinkBtn: document.getElementById('copy-link-btn'),
    restartBtn: document.getElementById('restart-btn'),
    exportStatus: document.getElementById('export-status'),
    canvas: document.getElementById('export-canvas'),
  };
  buildQuickSlots();
}

function bindEvents() {
  if (state.eventsBound) return;
  state.eventsBound = true;

  dom.restartBtn.addEventListener('click', startNewRound);
  if (dom.categorySelect) dom.categorySelect.addEventListener('change', handleCategoryChange);
  dom.exportBtn.addEventListener('click', handleExportClick);
  dom.shareBtn.addEventListener('click', handleShareClick);
  dom.copyLinkBtn.addEventListener('click', handleCopyLinkClick);

  dom.app.addEventListener('click', handleClick);
  dom.app.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('pointermove', handlePointerMove, { passive: false });
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerCancel);
}

function showError(error) {
  console.error(error);
  state.completed = false;
  dom.draftScreen.hidden = true;
  dom.resultScreen.hidden = true;
  if (dom.categorySelect) {
    dom.categorySelect.disabled = true;
    const placeholder = dom.categorySelect.querySelector('option');
    if (placeholder && !placeholder.value) {
      placeholder.textContent = 'Kategorie nicht verfügbar';
    }
  }
  dom.status.classList.add('is-error');
  dom.status.setAttribute('role', 'alert');
  dom.status.textContent =
    error instanceof Error && error.message
      ? error.message
      : 'Die Kategorie konnte nicht geladen werden.';
}

async function init() {
  cacheDom();
  bindEvents();
  applySeed(resolveInitialSeed());

  try {
    const manifest = await loadManifest();
    state.manifest = manifest;
    const seenIds = new Set();
    const entries = [];
    for (const rawEntry of getManifestEntries(manifest)) {
      const entry = normalizeManifestEntry(rawEntry);
      if (!entry) {
        console.warn('Ungültiger Kategorie-Eintrag im Manifest übersprungen.', rawEntry);
        continue;
      }
      if (seenIds.has(entry.id)) {
        console.warn(`Doppelte Kategorie-id "${entry.id}" im Manifest übersprungen.`);
        continue;
      }
      seenIds.add(entry.id);
      entries.push(entry);
    }
    state.categories = await Promise.all(entries.map(probeCategory));

    const initial = resolveInitialCategory(state.categories, manifest);
    if (!initial || !initial.category) {
      renderCategorySelect(state.categories, '');
      throw new Error('Keine Kategorie verfügbar.');
    }

    renderCategorySelect(state.categories, initial.id);
    storeCategory(initial.id);
    updateCategoryHash(initial.id);
    activateCategory(initial, initial.category);
  } catch (error) {
    showError(error);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}

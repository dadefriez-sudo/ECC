// Pure logic for the private "local mirror" of the app's data (no Capacitor, no
// browser APIs, so it can be unit tested in Node).
//
// Why a mirror exists: the phone's WebView keeps localStorage per web origin.
// Moving the app from the origin https://localhost to one on our own domain
// (needed for Clerk production keys) would make the app look empty, because the
// old origin's storage can't be read from the new one. The data is copied to a
// file in the app's private storage, which belongs to the app and not to any web
// origin, and restored from there the first time the new origin starts empty.

export const MAIN_KEY = 'compass.data.v1';

// Only the app's own data. Never sign-in/session keys (Clerk's), never backups
// or recovery copies (`.unreadable`, `.before-sync`).
export const MIRROR_KEYS = [
  MAIN_KEY,
  'compass.data.v1.sync-base',
  'compass.firedReminders',
  'keystone.activity.v1',
  'compass.map.view',
  'keystone.pendingEventDraft',
];

export const MIRROR_VERSION = 1;

// Same idea as isBackupShape() in store.jsx: something that really looks like
// Keystone data, never `{}`, an array, or another app's JSON.
export function looksLikeKeystoneData(value) {
  if (typeof value !== 'string' || !value) return false;
  let data;
  try {
    data = JSON.parse(value);
  } catch {
    return false;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const lists = ['goals', 'events', 'contacts', 'tasks', 'notes'];
  if (!lists.every((k) => data[k] === undefined || Array.isArray(data[k]))) return false;
  return lists.some((k) => Array.isArray(data[k]));
}

// Snapshot of the allow-listed keys. Returns null when there is nothing worth
// saving (no valid main data), so an empty or demo-only state can never replace
// a good mirror.
export function buildMirror(storage, { seq, now = Date.now(), origin = '' } = {}) {
  const items = {};
  for (const key of MIRROR_KEYS) {
    const v = storage.getItem(key);
    if (typeof v === 'string') items[key] = v;
  }
  if (!looksLikeKeystoneData(items[MAIN_KEY])) return null;
  return JSON.stringify({ v: MIRROR_VERSION, seq, savedAt: new Date(now).toISOString(), origin, items });
}

// Parses one mirror file's text. Returns { seq, items } or null if it's torn,
// from another version, or doesn't hold valid main data.
export function parseMirror(text) {
  if (typeof text !== 'string' || !text) return null;
  let m;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (!m || m.v !== MIRROR_VERSION || !Number.isFinite(m.seq) || !m.items || typeof m.items !== 'object') return null;
  if (!looksLikeKeystoneData(m.items[MAIN_KEY])) return null;
  return { seq: m.seq, items: m.items, savedAt: m.savedAt };
}

// Of the two alternating slot files, the newest valid one (or null).
export function pickNewest(texts) {
  const parsed = texts.map(parseMirror).filter(Boolean);
  if (!parsed.length) return null;
  return parsed.reduce((a, b) => (b.seq > a.seq ? b : a));
}

// What to restore into `storage`. Only ever when the main key is absent, i.e. a
// fresh origin: never replaces data that is already there. Other keys are
// filled in only if they're missing too.
export function planRestore(storage, mirror) {
  if (!mirror) return { restore: {}, needed: false };
  if (storage.getItem(MAIN_KEY) != null) return { restore: {}, needed: false };
  const restore = {};
  for (const key of MIRROR_KEYS) {
    if (typeof mirror.items[key] === 'string' && storage.getItem(key) == null) restore[key] = mirror.items[key];
  }
  return { restore, needed: true };
}

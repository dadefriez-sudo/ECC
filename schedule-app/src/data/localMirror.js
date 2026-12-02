// Keeps a private copy of the app's data in a file inside the app's own storage
// (not tied to any web origin), and restores it when the app starts on an origin
// that has none. See mirrorCore.js for why this exists. Native (Android/iOS)
// only; on the web build every function here does nothing.
//
// Two slot files are written alternately, each with a sequence number, so a write
// cut off by the app being killed can never destroy the last good copy.
import { buildMirror, pickNewest, parseMirror, planRestore, MIRROR_KEYS } from './mirrorCore.js';

const SLOTS = ['keystone-mirror-a.json', 'keystone-mirror-b.json'];
const DEBOUNCE_MS = 2000;

let overrides = null; // tests inject { fs, storage, enabled, origin }
let depsPromise = null;
let nextSeq = 1;
let nextSlot = 0;
let lastSig = null;
let blocked = false; // true if we must not overwrite a copy we failed to restore
let restoreAborted = false;
let timer = null;
let chain = Promise.resolve();
let listenersInstalled = false;

export function configureMirrorForTests(o) {
  overrides = o;
  nextSeq = 1;
  nextSlot = 0;
  lastSig = null;
  blocked = false;
  restoreAborted = false;
  clearTimeout(timer);
  timer = null;
  chain = Promise.resolve();
}

async function getDeps() {
  if (overrides) {
    return { enabled: overrides.enabled !== false, fs: overrides.fs, storage: overrides.storage, origin: overrides.origin || '' };
  }
  if (!depsPromise) {
    depsPromise = (async () => {
      const { Capacitor } = await import('@capacitor/core');
      if (!Capacitor.isNativePlatform()) return { enabled: false };
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
      const fs = {
        async read(path) {
          const r = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 });
          return typeof r.data === 'string' ? r.data : null;
        },
        async write(path, data) {
          await Filesystem.writeFile({ path, directory: Directory.Data, data, encoding: Encoding.UTF8, recursive: true });
        },
      };
      return { enabled: true, fs, storage: window.localStorage, origin: window.location.origin };
    })().catch(() => ({ enabled: false }));
  }
  return depsPromise;
}

const signature = (storage) => MIRROR_KEYS.map((k) => storage.getItem(k) ?? '').join('\u0000');

// Run once, before the app first reads its data. Restores the mirror only when
// this origin has no data of its own. Never throws.
// Resolves to 'skipped' | 'no-mirror' | 'not-needed' | 'restored' | 'failed'.
export async function restoreFromMirrorIfNeeded() {
  try {
    const { enabled, fs, storage } = await getDeps();
    if (!enabled) return 'skipped';
    const texts = await Promise.all(SLOTS.map((p) => fs.read(p).catch(() => null)));
    const parsed = texts.map(parseMirror);
    const newest = pickNewest(texts);
    if (newest) {
      nextSeq = newest.seq + 1;
      const idx = parsed.findIndex((m) => m && m.seq === newest.seq);
      nextSlot = idx === 0 ? 1 : 0; // write into the slot that does not hold the newest copy
    }
    if (!newest) return 'no-mirror';
    const { restore, needed } = planRestore(storage, newest);
    if (!needed) return 'not-needed';
    if (restoreAborted) {
      blocked = true;
      return 'failed';
    }
    try {
      for (const [key, value] of Object.entries(restore)) storage.setItem(key, value);
    } catch (err) {
      blocked = true; // keep the good file as it is
      console.warn('[mirror] restore failed:', err?.message);
      return 'failed';
    }
    return 'restored';
  } catch (err) {
    console.warn('[mirror] restore error:', err?.message);
    return 'failed';
  }
}

// Called if starting up gave up waiting: a late restore must not land after the
// app has already started with its own data, and the file must not be overwritten.
export function abortRestore() {
  restoreAborted = true;
  blocked = true;
}

async function flush() {
  const { enabled, fs, storage, origin } = await getDeps();
  if (!enabled || blocked) return;
  const sig = signature(storage);
  if (sig === lastSig) return;
  const text = buildMirror(storage, { seq: nextSeq, origin });
  if (!text) return;
  try {
    await fs.write(SLOTS[nextSlot], text);
    lastSig = sig;
    nextSeq += 1;
    nextSlot = nextSlot === 0 ? 1 : 0;
  } catch (err) {
    console.warn('[mirror] write failed:', err?.message);
  }
}

export function flushMirrorNow() {
  clearTimeout(timer);
  timer = null;
  chain = chain.then(flush).catch(() => {});
  return chain;
}

// Debounced: call after every save of the app's data.
export function scheduleMirror() {
  if (blocked) return;
  clearTimeout(timer);
  timer = setTimeout(flushMirrorNow, DEBOUNCE_MS);
  installListeners();
}

function installListeners() {
  if (listenersInstalled || typeof document === 'undefined') return;
  listenersInstalled = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushMirrorNow();
  });
  window.addEventListener('pagehide', () => flushMirrorNow());
}

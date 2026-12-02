import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMirror, parseMirror, pickNewest, planRestore, looksLikeKeystoneData, MAIN_KEY } from '../src/data/mirrorCore.js';
import { configureMirrorForTests, flushMirrorNow, restoreFromMirrorIfNeeded, abortRestore } from '../src/data/localMirror.js';

const makeStorage = (init = {}, { failSet = false } = {}) => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (failSet) throw new Error('quota');
      m.set(k, String(v));
    },
    removeItem: (k) => m.delete(k),
    _map: m,
  };
};
const makeFs = () => {
  const files = new Map();
  return {
    files,
    read: async (p) => {
      if (!files.has(p)) throw new Error('missing');
      return files.get(p);
    },
    write: async (p, d) => {
      files.set(p, d);
    },
  };
};
const data = (n = 1) => JSON.stringify({ goals: [], events: Array.from({ length: n }, (_, i) => ({ id: `e${i}` })), contacts: [{ id: 'c1' }] });

test('valid-data check accepts real data and rejects look-alikes', () => {
  assert.equal(looksLikeKeystoneData(data()), true);
  for (const bad of [null, '', '{}', '[]', 'not json', '{"goals":"x"}', '{"other":1}']) {
    assert.equal(looksLikeKeystoneData(bad), false, String(bad));
  }
});

test('a mirror only contains the app data keys, never sign-in or recovery keys', () => {
  const s = makeStorage({
    [MAIN_KEY]: data(),
    'compass.firedReminders': '{}',
    '__clerk_client_jwt': 'secret-token',
    [`${MAIN_KEY}.unreadable`]: 'junk',
    [`${MAIN_KEY}.before-sync`]: data(),
  });
  const m = parseMirror(buildMirror(s, { seq: 1 }));
  assert.deepEqual(Object.keys(m.items).sort(), [MAIN_KEY, 'compass.firedReminders'].sort());
  assert.ok(!JSON.stringify(m).includes('secret-token'));
});

test('nothing is mirrored when there is no valid main data', () => {
  assert.equal(buildMirror(makeStorage({}), { seq: 1 }), null);
  assert.equal(buildMirror(makeStorage({ [MAIN_KEY]: '{}' }), { seq: 1 }), null);
});

test('parse rejects torn, wrong-version and invalid-data files; newest valid wins', () => {
  const good1 = buildMirror(makeStorage({ [MAIN_KEY]: data(1) }), { seq: 1 });
  const good2 = buildMirror(makeStorage({ [MAIN_KEY]: data(2) }), { seq: 2 });
  assert.equal(parseMirror(good1.slice(0, 40)), null); // torn
  assert.equal(parseMirror(JSON.stringify({ v: 99, seq: 1, items: {} })), null);
  assert.equal(pickNewest([good1, good2]).seq, 2);
  assert.equal(pickNewest([good1, good2.slice(0, 50)]).seq, 1); // newest is torn: fall back
  assert.equal(pickNewest([null, null]), null);
});

test('restore fills an empty origin and never replaces existing data', () => {
  const mirror = parseMirror(buildMirror(makeStorage({ [MAIN_KEY]: data(3), 'compass.map.view': '{"z":5}' }), { seq: 1 }));
  const empty = makeStorage({});
  const plan = planRestore(empty, mirror);
  assert.equal(plan.needed, true);
  assert.deepEqual(Object.keys(plan.restore).sort(), [MAIN_KEY, 'compass.map.view'].sort());
  const full = makeStorage({ [MAIN_KEY]: data(1) });
  assert.deepEqual(planRestore(full, mirror), { restore: {}, needed: false });
});

test('end to end: data written on the old origin comes back on a fresh one', async () => {
  const fs = makeFs();
  const oldOrigin = makeStorage({ [MAIN_KEY]: data(5), 'keystone.activity.v1': '[1]' });
  configureMirrorForTests({ fs, storage: oldOrigin, origin: 'https://localhost' });
  await restoreFromMirrorIfNeeded(); // release 1: nothing to restore yet
  await flushMirrorNow();
  assert.equal(fs.files.size, 1);

  oldOrigin.setItem(MAIN_KEY, data(6)); // a later change goes to the other slot
  await flushMirrorNow();
  assert.equal(fs.files.size, 2);

  const fresh = makeStorage({}); // new origin: empty storage, same app files
  configureMirrorForTests({ fs, storage: fresh, origin: 'https://app.example.com' });
  assert.equal(await restoreFromMirrorIfNeeded(), 'restored');
  assert.equal(JSON.parse(fresh.getItem(MAIN_KEY)).events.length, 6);
  assert.equal(fresh.getItem('keystone.activity.v1'), '[1]');

  // the next launch has data of its own, so nothing is restored again
  assert.equal(await restoreFromMirrorIfNeeded(), 'not-needed');
});

test('writing unchanged data does not write again, and writes alternate slots', async () => {
  const fs = makeFs();
  const s = makeStorage({ [MAIN_KEY]: data(1) });
  configureMirrorForTests({ fs, storage: s });
  await flushMirrorNow();
  await flushMirrorNow();
  assert.deepEqual([...fs.files.keys()], ['keystone-mirror-a.json']);
  s.setItem(MAIN_KEY, data(2));
  await flushMirrorNow();
  assert.deepEqual([...fs.files.keys()].sort(), ['keystone-mirror-a.json', 'keystone-mirror-b.json']);
});

test('a cut-off write leaves the older copy usable', async () => {
  const fs = makeFs();
  const s = makeStorage({ [MAIN_KEY]: data(1) });
  configureMirrorForTests({ fs, storage: s });
  await flushMirrorNow(); // slot a, seq 1
  s.setItem(MAIN_KEY, data(2));
  await flushMirrorNow(); // slot b, seq 2
  fs.files.set('keystone-mirror-b.json', fs.files.get('keystone-mirror-b.json').slice(0, 30)); // torn

  const fresh = makeStorage({});
  configureMirrorForTests({ fs, storage: fresh });
  assert.equal(await restoreFromMirrorIfNeeded(), 'restored');
  assert.equal(JSON.parse(fresh.getItem(MAIN_KEY)).events.length, 1);
});

test('after a failed restore the good file is never overwritten', async () => {
  const fs = makeFs();
  configureMirrorForTests({ fs, storage: makeStorage({ [MAIN_KEY]: data(4) }) });
  await flushMirrorNow();
  const before = new Map(fs.files);

  const broken = makeStorage({}, { failSet: true });
  configureMirrorForTests({ fs, storage: broken });
  // keep the files from the first run
  for (const [k, v] of before) fs.files.set(k, v);
  assert.equal(await restoreFromMirrorIfNeeded(), 'failed');
  broken._map.set(MAIN_KEY, data(0)); // the app then starts on demo data
  await flushMirrorNow();
  assert.deepEqual([...fs.files.entries()], [...before.entries()]);
});

test('a restore that was given up on does nothing late and protects the file', async () => {
  const fs = makeFs();
  configureMirrorForTests({ fs, storage: makeStorage({ [MAIN_KEY]: data(2) }) });
  await flushMirrorNow();
  const fresh = makeStorage({});
  configureMirrorForTests({ fs, storage: fresh });
  abortRestore();
  assert.equal(await restoreFromMirrorIfNeeded(), 'failed');
  assert.equal(fresh.getItem(MAIN_KEY), null);
});

test('the web build (not native) does nothing', async () => {
  const fs = makeFs();
  const s = makeStorage({ [MAIN_KEY]: data(1) });
  configureMirrorForTests({ fs, storage: s, enabled: false });
  assert.equal(await restoreFromMirrorIfNeeded(), 'skipped');
  await flushMirrorNow();
  assert.equal(fs.files.size, 0);
});

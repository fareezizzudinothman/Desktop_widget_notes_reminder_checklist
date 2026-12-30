'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store } = require('../src/core/store');
const { reduce } = require('../src/core/actions');

function tempFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'data', 'data.json');
}
const add = (store, text) => store.set(reduce(store.state, { type: 'note/add', text }));

test('saves and reloads', (t) => {
  const file = tempFile(t);
  const store = new Store(file);
  add(store, 'héllo 你好');
  store.flush();
  assert.deepEqual(new Store(file).state, store.state);
  assert.equal(fs.existsSync(`${file}.tmp`), false);
});

test('debounce writes without an explicit flush', async (t) => {
  const file = tempFile(t);
  const store = new Store(file, { delay: 5 });
  add(store, 'x');
  assert.equal(fs.existsSync(file), false);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(new Store(file).state.notes.length, 1);
});

test('a corrupt file falls back to the backup and is kept', (t) => {
  const file = tempFile(t);
  const store = new Store(file);
  add(store, 'one');
  store.flush();
  add(store, 'two');
  store.flush();
  fs.writeFileSync(file, '{ broken');
  assert.deepEqual(new Store(file).state.notes.map((n) => n.text), ['one']);
  assert.ok(fs.readdirSync(path.dirname(file)).some((f) => f.includes('.corrupt-')));
});

test('a failed write is reported and the data stays pending', (t) => {
  const file = tempFile(t);
  fs.writeFileSync(path.dirname(file), 'a file where the folder should be');
  const errors = [];
  let store;
  try { store = new Store(file, { onError: (e) => errors.push(e) }); } catch { return; }
  add(store, 'x');
  store.flush();
  assert.equal(errors.length, 1);
  fs.rmSync(path.dirname(file));
  store.flush();
  assert.equal(new Store(file).state.notes.length, 1);
});

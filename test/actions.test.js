'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { defaultState, normalize, reduce } = require('../src/core/actions');

const run = (state, ...actions) => actions.reduce((s, a) => reduce(s, a, 1_000_000), state);

test('notes: add, edit, recolour, reject unknown colours', () => {
  let s = run(defaultState(), { type: 'note/add', text: 'a', color: 'blue' });
  const { id } = s.notes[0];
  s = run(s, { type: 'note/text', id, text: 'b' }, { type: 'note/color', id, color: 'pink' },
    { type: 'note/color', id, color: 'javascript:' });
  assert.deepEqual(s.notes, [{ id, text: 'b', color: 'pink' }]);
});

test('empty notes are never created', () => {
  const s = defaultState();
  for (const text of [undefined, '', '  \n\t ']) assert.equal(reduce(s, { type: 'note/add', text }), s);
});

test('new notes get varied colours, never the same twice in a row', () => {
  let s = defaultState();
  for (let i = 0; i < 200; i++) s = run(s, { type: 'note/add', text: 'x' });
  assert.equal(new Set(s.notes.map((n) => n.color)).size, 5);
  assert.ok(s.notes.every((n, i) => i === 0 || n.color !== s.notes[i - 1].color));
});

test('checklists: add, toggle, rename, clear done', () => {
  let s = run(defaultState(), { type: 'checklist/add', title: ' Shop ' });
  const { id } = s.checklists[0];
  s = run(s, { type: 'item/add', id, text: 'Milk' }, { type: 'item/add', id, text: 'Eggs' },
    { type: 'item/add', id, text: '   ' }, { type: 'checklist/title', id, title: 'Food' });
  assert.equal(s.checklists[0].items.length, 2);
  const itemId = s.checklists[0].items[0].id;
  s = run(s, { type: 'item/toggle', id, itemId });
  assert.equal(s.checklists[0].items[0].done, true);
  s = run(s, { type: 'checklist/clear-done', id });
  assert.deepEqual(s.checklists[0].items.map((i) => i.text), ['Eggs']);
  s = run(s, { type: 'item/delete', id, itemId: s.checklists[0].items[0].id });
  assert.equal(s.checklists[0].items.length, 0);
  assert.equal(s.checklists[0].title, 'Food');
});

test('reminders: needs a title and a valid time', () => {
  const s = run(defaultState(), { type: 'reminder/add', title: '', dueAt: 5 },
    { type: 'reminder/add', title: 'x', dueAt: NaN },
    { type: 'reminder/add', title: 'ok', dueAt: 5, repeat: 'hourly' });
  assert.equal(s.reminders.length, 1);
  assert.equal(s.reminders[0].repeat, 'none');
});

test('delete then restore returns the entry to its place', () => {
  let s = run(defaultState(), ...['c', 'b', 'a'].map((text) => ({ type: 'note/add', text })));
  const entry = s.notes[1];
  s = run(s, { type: 'delete', list: 'notes', id: entry.id });
  assert.equal(s.notes.length, 2);
  const restore = { type: 'restore', list: 'notes', entry, index: 1 };
  s = run(s, restore, restore);
  assert.deepEqual(s.notes.map((n) => n.text), ['a', 'b', 'c']);
});

test('unknown or hostile actions change nothing', () => {
  const s = defaultState();
  for (const a of [null, {}, { type: 'constructor' }, { type: '__proto__' },
    { type: 'delete', list: 'settings', id: 'x' }, { type: 'settings/theme', theme: 'neon' }]) {
    assert.equal(reduce(s, a), s);
  }
});

test('normalize repairs damaged data', () => {
  const s = normalize({ notes: [null, { text: 5 }], checklists: 'no',
    reminders: [{ title: 'no time' }], settings: { theme: 'neon', bubble: { x: 'a' } } });
  assert.equal(s.notes.length, 1);
  assert.equal(s.notes[0].text, '');
  assert.deepEqual(s.checklists, []);
  assert.deepEqual(s.reminders, []);
  assert.deepEqual(s.settings, defaultState().settings);
});

test('early alerts are validated, and older saved reminders do not alert twice', () => {
  const now = new Date(2026, 5, 1).getTime();
  const dueAt = now + 3 * 86_400_000;
  const [r] = reduce(defaultState(), { type: 'reminder/add', title: 'Tax', dueAt, early: [1, 7, 2, 'x'] }, now).reminders;
  assert.deepEqual(r.early, [7, 1]);
  assert.equal(r.alertedAt, now); // the 1 week alert is already in the past
  const load = (x) => normalize({ reminders: [{ title: 'Old', dueAt: 5, ...x }] }).reminders[0];
  assert.deepEqual([load({}).early, load({}).alertedAt], [[], null]);
  assert.equal(load({ ringing: true }).alertedAt, 5);
  assert.equal(load({ snoozedUntil: 9 }).alertedAt, 5);
});

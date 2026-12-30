'use strict';
// Runs the real pages in jsdom (a simulated page, no window) with the real reducer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const { normalize, reduce } = require('../src/core/actions');
const { THEMES } = require('../src/core/themes');
const { ICONS } = require('../src/renderer/icons');

const file = (name) => fs.readFileSync(path.join(__dirname, '../src/renderer', name), 'utf8');
// Load a page script as Electron does: a real top-level script, with `window.widget` fixed in
// place by contextBridge. (window.eval would hide clashes with that name.)
function load(dom, name, widget) {
  Object.defineProperty(dom.window, 'widget', { value: widget, enumerable: true });
  for (const script of ['icons.js', name]) {
    new vm.Script(file(script), { filename: script }).runInContext(dom.getInternalVMContext());
  }
}
const settle = () => new Promise((r) => setTimeout(r, 0));

async function open(t, data) {
  const dom = new JSDOM(file('panel.html'), { runScripts: 'outside-only' });
  const { window } = dom;
  t.after(() => window.close());
  const h = { window, state: normalize(data), hidden: 0, copies: [], icons: [], iconSaved: true, autostart: false, push: {} };
  const view = () => structuredClone({ ...h.state, autostart: h.autostart });
  // jsdom cannot draw, so record what would be drawn.
  h.drawn = [];
  const ctx = new Proxy({}, { get: (o, k) => o[k] ?? ((...a) => h.drawn.push([k, ...a])), set: (o, k, v) => { o[k] = v; return true; } });
  window.HTMLCanvasElement.prototype.getContext = () => ctx;
  window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA';
  window.Path2D = class {};
  window.createImageBitmap = async (f) => {
    if (f.type !== 'image/jpeg') throw new Error('not a picture');
    return { width: 400, height: 300 };
  };
  window.CSS = { escape: (s) => s };
  load(dom, 'panel.js', {
    getState: async () => view(),
    dispatch: async (a) => { h.state = reduce(h.state, a); return view(); },
    setAutostart: async (on) => { h.autostart = on; return view(); },
    hidePanel: () => h.hidden++,
    setIcon: async (...a) => { h.icons.push(a); return h.iconSaved; },
    onIcon: (fn) => { h.push.icon = fn; },
    copy: (text) => h.copies.push(text),
    onState: (fn) => { h.push.state = () => fn(view()); },
    onShowReminders: (fn) => { h.push.reminders = fn; },
  });
  await settle();
  h.$ = (s) => window.document.querySelector(s);
  h.all = (s) => [...window.document.querySelectorAll(s)];
  h.click = async (target) => { (typeof target === 'string' ? h.$(target) : target).click(); await settle(); };
  h.button = (label) => h.all('button').find((b) => b.textContent === label);
  h.type = async (s, value) => {
    h.$(s).focus();
    h.$(s).value = value;
    h.$(s).dispatchEvent(new window.Event('input', { bubbles: true }));
    await settle();
  };
  h.submit = async (s) => {
    h.$(s).dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await settle();
  };
  return h;
}

test('notes: add, type, recolour, delete, undo', async (t) => {
  const h = await open(t);
  await h.type('#add-note textarea', '   ');
  await h.submit('#add-note');
  assert.equal(h.state.notes.length, 0);
  assert.equal(h.$('#note-error').hidden, false);
  await h.type('#add-note textarea', 'Call');
  assert.equal(h.$('#note-error').hidden, true);
  await h.submit('#add-note');
  assert.equal(h.$('#add-note textarea').value, '');
  await h.type('.note textarea', 'Call supplier');
  await h.click('.swatch.blue');
  assert.deepEqual([h.state.notes[0].text, h.state.notes[0].color], ['Call supplier', 'blue']);
  assert.ok(h.$('.note.blue'));
  await h.click(h.button('Delete'));
  assert.equal(h.state.notes.length, 0);
  await h.click('#undo button');
  assert.equal(h.state.notes[0].text, 'Call supplier');
  assert.equal(h.$('#undo').hidden, true);
});

test('every note has a Copy button that copies its latest text', async (t) => {
  const h = await open(t, { notes: [{ id: 'a', text: 'first' }, { id: 'b', text: 'second' }, { id: 'c', text: '' }] });
  const copies = h.all('.note .copy');
  assert.equal(copies.length, 3);
  assert.ok(copies.every((b) => b.querySelector('svg') && b.textContent === ''));
  await h.type('.note textarea', 'first, edited');
  for (const b of copies) await h.click(b);
  assert.deepEqual(h.copies, ['first, edited', 'second']);
  assert.deepEqual(copies.map((b) => b.getAttribute('aria-label')), ['Copied', 'Copied', 'Copy note']);
});

test('quick click then typing still redraws and keeps the text', async (t) => {
  const h = await open(t, { notes: [{ id: 'n', text: 'a' }] });
  h.$('.swatch.pink').click();
  await h.type('.note textarea', 'ab');
  assert.ok(h.$('.note.pink'));
  assert.equal(h.$('.note textarea').value, 'ab');
});

test('user text is shown as text, never as HTML', async (t) => {
  const evil = '<img src=x onerror=alert(1)>';
  const h = await open(t, { checklists: [{ title: evil, items: [{ text: evil }] }],
    reminders: [{ title: evil, dueAt: 1 }] });
  assert.equal(h.all('img').length, 0);
  assert.equal(h.$('.reminder strong').textContent, evil);
});

test('checklist: create, add items, tick, clear', async (t) => {
  const h = await open(t);
  await h.click('#tab-checklists');
  assert.equal(h.$('#notes').hidden, true);
  h.$('#add-checklist input').value = 'Groceries';
  await h.submit('#add-checklist');
  for (const text of ['Milk', 'Eggs']) {
    h.$('#checklists .list form input').value = text;
    await h.submit('#checklists .list form');
  }
  await h.click('.item input');
  assert.equal(h.$('.progress').textContent, '1 of 2');
  await h.click(h.button('Clear done'));
  assert.deepEqual(h.state.checklists[0].items.map((i) => i.text), ['Eggs']);
  await h.type('.check-title', 'Food');
  assert.equal(h.state.checklists[0].title, 'Food');
  const heading = h.$('.check-title').parentElement;
  assert.equal(heading.lastElementChild.textContent, 'Delete list');
  await h.click(heading.lastElementChild);
  assert.equal(h.state.checklists.length, 0);
});

test('reminder form explains problems and adds valid reminders', async (t) => {
  const h = await open(t);
  await h.submit('#add-reminder');
  assert.match(h.$('#reminder-error').textContent, /what to be reminded/);
  const { title, due, repeat } = h.$('#add-reminder').elements;
  title.value = 'Report';
  due.value = '2020-01-01T09:00';
  await h.submit('#add-reminder');
  assert.match(h.$('#reminder-error').textContent, /future/);
  due.value = '2099-01-01T09:00';
  repeat.value = 'weekly';
  await h.submit('#add-reminder');
  assert.equal(h.$('#reminder-error').hidden, true);
  assert.equal(h.state.reminders[0].dueAt, new Date(2099, 0, 1, 9).getTime());
  assert.equal(h.state.reminders[0].repeat, 'weekly');
});

test('ringing reminder can be snoozed, then completed', async (t) => {
  const h = await open(t, { reminders: [{ id: 'r', title: 'Pay', dueAt: 1000, ringing: true }] });
  h.push.reminders();
  assert.equal(h.$('#reminders').hidden, false);
  assert.equal(h.$('#ring-count').textContent, '1');
  await h.click(h.button('Snooze 10 min'));
  assert.ok(h.state.reminders[0].snoozedUntil > Date.now());
  assert.match(h.$('.when').textContent, /^Snoozed/);
  assert.equal(h.$('#ring-count').hidden, true);
  await h.click(h.button('Done'));
  assert.equal(h.state.reminders[0].done, true);
});

test('an update arriving while typing keeps focus and text', async (t) => {
  const h = await open(t, { notes: [{ id: 'n', text: 'old' }] });
  h.$('.note textarea').focus();
  h.$('.note textarea').value = 'half typed';
  h.push.state();
  assert.equal(h.window.document.activeElement, h.$('.note textarea'));
  assert.equal(h.$('.note textarea').value, 'half typed');
});

test('search covers all sections; Escape clears, then hides', async (t) => {
  const h = await open(t, { notes: [{ text: 'Buy MILK' }, { text: 'other' }],
    checklists: [{ title: 'Shop', items: [{ text: 'milk' }] }], reminders: [{ title: 'Bill', dueAt: 1 }] });
  await h.type('#search', 'milk');
  assert.deepEqual(['notes', 'checklists', 'reminders'].map((s) => h.$(`#${s}`).hidden), [false, false, true]);
  assert.equal(h.all('.note').length, 1);
  await h.type('#search', 'zzz');
  assert.equal(h.$('#no-results').hidden, false);
  const esc = () => h.window.document.dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Escape' }));
  esc();
  assert.equal(h.all('.note').length, 2);
  assert.equal(h.hidden, 0);
  esc();
  assert.equal(h.hidden, 1);
});

test('pin and start with Windows controls', async (t) => {
  const h = await open(t);
  await h.click('#pin');
  assert.equal(h.state.settings.pinned, false);
  assert.equal(h.$('#pin').getAttribute('aria-pressed'), 'false');
  await h.click('#autostart');
  assert.equal(h.autostart, true);
});

test('theme picker opens, applies every theme, and closes with Escape', async (t) => {
  const h = await open(t);
  assert.equal(h.$('#settings').hidden, true);
  await h.click('#settings-button');
  assert.equal(h.$('#settings').hidden, false);
  assert.deepEqual(h.all('#themes button').map((b) => b.dataset.theme), Object.keys(THEMES));
  for (const theme of Object.keys(THEMES)) {
    await h.click(`#themes [data-theme=${theme}]`);
    assert.equal(h.state.settings.theme, theme);
    assert.equal(h.window.document.documentElement.dataset.theme, theme);
    assert.equal(h.all('#themes [aria-pressed=true]').length, 1);
  }
  h.window.document.dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(h.$('#settings').hidden, true);
  assert.equal(h.hidden, 0);
});

test('icon picker offers ready-made icons and marks the current one', async (t) => {
  const h = await open(t);
  h.push.icon({ name: 'star', picture: null });
  assert.equal(h.all('#icons button').length, Object.keys(ICONS).length);
  assert.equal(h.$('#icons [aria-pressed=true]').dataset.icon, 'star');
  await h.click('#icons [data-icon=heart]');
  assert.deepEqual(h.icons, [['heart', 'data:image/png;base64,AAAA']]);
  h.push.icon({ name: 'custom', picture: 'data:image/png;base64,BBBB' });
  assert.match(h.$('#icons [data-icon=custom]').textContent, /My picture/);
});

test('an uploaded picture is cropped to a centred circle; other files are explained', async (t) => {
  const h = await open(t);
  const upload = async (type) => {
    Object.defineProperty(h.$('#picture'), 'files', { value: [{ type }], configurable: true });
    h.$('#picture').dispatchEvent(new h.window.Event('change'));
    await settle();
  };
  await upload('text/plain');
  assert.match(h.$('#icon-error').textContent, /could not be opened/);
  assert.equal(h.icons.length, 0);
  await upload('image/jpeg');
  assert.deepEqual(h.drawn.map((d) => d[0]), ['beginPath', 'arc', 'clip', 'drawImage']);
  assert.deepEqual(h.drawn.at(-1).slice(2), [50, 0, 300, 300, 0, 0, 256, 256]);
  assert.equal(h.icons[0][0], 'custom');
  assert.equal(h.$('#icon-error').hidden, true);
  h.iconSaved = false;
  await upload('image/jpeg');
  assert.match(h.$('#icon-error').textContent, /could not be saved/);
});

test('button page reports click and drag, and shows the badge', (t) => {
  const dom = new JSDOM(file('bubble.html'), { runScripts: 'outside-only' });
  const { window } = dom;
  t.after(() => window.close());
  const phases = [];
  let ring;
  let theme;
  let icon;
  load(dom, 'bubble.js', { dragBubble: (p) => phases.push(p), onRinging: (fn) => { ring = fn; },
    onTheme: (fn) => { theme = fn; },
    onIcon: (fn) => { icon = fn; } });
  const button = window.document.getElementById('bubble');
  button.setPointerCapture = () => {};
  const fire = (type) => button.dispatchEvent(new window.MouseEvent(type, { button: 0 }));
  ['pointermove', 'pointerdown', 'pointermove', 'pointerup', 'pointermove'].forEach(fire);
  assert.deepEqual(phases, ['start', 'move', 'end']);
  theme('ocean');
  assert.equal(window.document.documentElement.dataset.theme, 'ocean');
  const [svg, img] = [button.querySelector('svg'), button.querySelector('img')];
  icon({ name: 'custom', picture: 'data:image/png;base64,BBBB' });
  assert.deepEqual([img.hidden, svg.hasAttribute('hidden')], [false, true]);
  icon({ name: 'star', picture: null });
  assert.deepEqual([img.hidden, svg.hasAttribute('hidden')], [true, false]);
  assert.equal(svg.firstElementChild.getAttribute('d'), ICONS.star.path);
  ring(12);
  assert.equal(window.document.getElementById('badge').textContent, '9+');
  ring(0);
  assert.equal(window.document.getElementById('badge').hidden, true);
});

test('early alerts: chosen in the form, changed on the card, answered with Got it', async (t) => {
  const h = await open(t);
  const box = (days) => h.$(`#new-early [data-days="${days}"]`);
  const hint = () => h.$('#new-early .early-hint');
  assert.equal(hint().hidden, true);
  await h.click(box(1)); // due in an hour, once: can be ticked, and says why it will not alert
  assert.equal(box(1).checked, true);
  assert.match(hint().textContent, /^1 day early has already passed/);
  await h.type('#add-reminder [name=due]', '2099-01-01T09:00');
  assert.equal(hint().hidden, true);
  await h.click(box(1));
  await h.click(box(30));
  await h.click(box(7));
  await h.type('#add-reminder [name=repeat]', 'daily');
  assert.match(hint().textContent, /before the first date only/);
  h.$('#add-reminder [name=title]').value = 'Rent';
  await h.submit('#add-reminder');
  assert.deepEqual(h.state.reminders[0].early, [30, 7]);
  assert.equal(box(7).checked, false);
  await h.click('.reminder [data-days="1"]');
  assert.deepEqual(h.state.reminders[0].early, [30, 7, 1]);

  h.state.reminders[0].ringing = true;
  h.push.state();
  assert.match(h.$('.when').textContent, /^Coming up/);
  await h.click(h.button('Got it'));
  assert.equal(h.state.reminders[0].ringing, false);
  assert.equal(h.state.reminders[0].done, false);
});

test('reminder dates show the year only when it is not this year', async (t) => {
  const year = new Date().getFullYear();
  const h = await open(t, { reminders: [year, year + 1].map((y) => ({ title: 'Tax', dueAt: new Date(y, 5, 1, 9).getTime() })) });
  const [now, next] = h.all('.when').map((e) => e.textContent);
  assert.doesNotMatch(now, new RegExp(year));
  assert.match(next, new RegExp(year + 1));
});

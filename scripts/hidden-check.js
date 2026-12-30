'use strict';
// Runs the real app in real Electron without showing anything: windows are never shown, data is
// temporary, and the tray, notifications, shortcut and startup setting are stand-ins.
// Usage: npm run check:hidden [-- folder-for-panel-images]
const electron = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { start } = require('../src/app');

const { app, screen } = electron;
const images = process.argv[2] && process.argv[2] !== '.' ? process.argv[2] : null;
// Electron still holds its profile open while exiting, so clear what earlier runs left behind.
for (const name of fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('sticky-hidden-'))) {
  try { fs.rmSync(path.join(os.tmpdir(), name), { recursive: true, force: true }); } catch { /* in use */ }
}
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-hidden-'));
app.setPath('userData', path.join(temp, 'profile')); // separate from a running widget
app.getLoginItemSettings = () => ({ openAtLogin: app.fakeLogin === true });
app.setLoginItemSettings = (s) => { app.fakeLogin = s.openAtLogin; };

const windows = [];
const toasts = [];
const problems = [];
let copied = ''; // stand-in, so the user's real clipboard is left alone
let cursor = { x: 500, y: 500 };

class HiddenWindow extends electron.BrowserWindow {
  constructor(options) {
    super({ ...options, show: false,
      webPreferences: { ...options.webPreferences, backgroundThrottling: false, offscreen: true } });
    this.shown = false;
    windows.push(this);
    const wc = this.webContents;
    wc.on('console-message', (e) => { if (['error', 'warning'].includes(e.level)) problems.push(e.message); });
    wc.on('preload-error', (_e, _p, err) => problems.push(`preload: ${err.message}`));
    wc.on('render-process-gone', (_e, d) => problems.push(`page crashed: ${d.reason}`));
  }
  show() { this.shown = true; }
  showInactive() { this.shown = true; }
  hide() { this.shown = false; }
  focus() {}
  moveTop() {}
  isVisible() { return this.shown; }
}
class FakeNotification extends EventEmitter {
  static isSupported() { return true; }
  constructor(options) { super(); this.options = options; toasts.push(this); }
  show() {}
  close() {}
}
class FakeTray extends EventEmitter { setToolTip() {} setContextMenu() {} setImage(i) { this.image = i; } }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await fn()) return;
  throw new Error(`timed out: ${what}`);
}
let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log(`ok    ${name}`); }
  catch (err) { failed++; console.log(`FAIL  ${name}: ${err.message}`); }
}

async function main() {
  const starting = start({ ...electron, app, BrowserWindow: HiddenWindow, Notification: FakeNotification,
    Tray: FakeTray, Menu: electron.Menu, dialog: electron.dialog, ipcMain: electron.ipcMain,
    nativeTheme: electron.nativeTheme, powerMonitor: new EventEmitter(),
    nativeImage: electron.nativeImage,
    systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: false }) },
    clipboard: { writeText: (value) => { copied = value; } },
    shell: { writeShortcutLink: () => true },
    screen: { getCursorScreenPoint: () => cursor, on() {},
      getPrimaryDisplay: () => screen.getPrimaryDisplay(),
      getDisplayMatching: (b) => screen.getDisplayMatching(b),
      getDisplayNearestPoint: (p) => screen.getDisplayNearestPoint(p) },
  }, { dataDir: path.join(temp, 'data') });
  await starting;
  const [bubble, panel, effect] = windows;
  await until('pages load', () => windows.every((w) => !w.webContents.isLoading()));
  const js = (code) => panel.webContents.executeJavaScript(`(() => { ${code} })()`, true);
  const click = (s) => js(`document.querySelector(${JSON.stringify(s)}).click()`);
  const press = (label) => js(`[...document.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(label)}).click()`);
  const seen = (s) => js(`const e = document.querySelector(${JSON.stringify(s)}); return !!e && e.checkVisibility()`);
  const text = (s) => js(`return document.querySelector(${JSON.stringify(s)})?.textContent ?? ''`);
  const type = async (s, value) => {
    await js(`document.querySelector(${JSON.stringify(s)}).focus()`);
    await panel.webContents.insertText(value);
  };
  const mouse = (kind, x = 32, y = 32) => bubble.webContents.sendInputEvent(
    { type: kind, x, y, button: 'left', clickCount: 1, modifiers: kind === 'mouseMove' ? ['leftButtonDown'] : [] });
  const picture = async (name) => {
    if (!images) return;
    await sleep(400);
    fs.writeFileSync(path.join(images, `${name}.png`), (await panel.webContents.capturePage()).toPNG());
  };

  await check('panel script runs and draws', () => until('first draw', () => text('#notes .empty')));
  await check('click on the round button shows, then hides the panel', async () => {
    mouse('mouseDown'); mouse('mouseUp');
    await until('panel shown', () => panel.shown);
    mouse('mouseDown'); mouse('mouseUp');
    await until('panel hidden', () => !panel.shown);
  });
  await check('open and close animation plays, then leaves only the panel', async () => {
    const played = [];
    electron.ipcMain.on('effect', (_e, _run, phase) => played.push(phase));
    const shot = async (name) => {
      if (images) fs.writeFileSync(path.join(images, `${name}.png`), (await effect.webContents.capturePage()).toPNG());
    };
    for (const name of ['open', 'close']) {
      played.length = 0;
      mouse('mouseDown'); mouse('mouseUp');
      await until(`${name} starts`, () => played.includes('ready'));
      await sleep(180);
      await shot(`animation-${name}`);
      await until(`${name} ends`, () => played.includes('done') && !effect.shown);
      assert.equal(panel.shown, name === 'open');
    }
  });
  await check('dragging moves the button without opening the panel', async () => {
    const before = bubble.getBounds();
    mouse('mouseDown'); await sleep(100);
    cursor = { x: cursor.x - 200, y: cursor.y + 60 };
    mouse('mouseMove', 34, 34); await sleep(100); mouse('mouseUp', 34, 34);
    await until('button moved', () => bubble.getBounds().x === before.x - 200);
    assert.equal(panel.shown, false);
    assert.equal(bubble.getBounds().width, before.width);
  });
  await check('notes: add, type, colour, delete, undo', async () => {
    await click('#add-note button');
    assert.ok(await seen('#note-error'));
    await type('#add-note textarea', 'Call supplier');
    await click('#add-note button');
    await until('note', () => seen('.note textarea'));
    await click('.swatch.blue');
    await until('blue', () => seen('.note.blue'));
    assert.equal(await js(`return document.querySelector('.note textarea').value`), 'Call supplier');
    await click('.note .copy');
    await until('copied', () => copied === 'Call supplier');
    await press('Delete');
    await until('deleted', () => seen('#notes .empty'));
    await click('#undo button');
    await until('restored', () => seen('.note.blue'));
    await type('#add-note textarea', 'Ideas for the trip');
    await click('#add-note button');
    await until('second', () => js(`return document.querySelectorAll('.note').length === 2`));
    await picture('notes');
  });
  await check('checklist: create, add items, tick', async () => {
    await click('#tab-checklists');
    await type('#add-checklist input', 'Groceries');
    await click('#add-checklist button');
    for (const [i, item] of ['Milk', 'Eggs'].entries()) {
      await until('list', () => seen('#checklists .list form input'));
      await type('#checklists .list form input', item);
      await click('#checklists .list form button');
      await until(item, () => js(`return document.querySelectorAll('.item').length === ${i + 1}`));
    }
    await click('.item input');
    await until('progress', async () => (await text('.progress')) === '1 of 2');
    await picture('checklist');
  });
  await check('reminders: add, ring, notify, snooze, done', async () => {
    await click('#tab-reminders');
    await type('#add-reminder [name=title]', 'Send report');
    // Typed text does not reach a date box, so set it the way the date picker does.
    await js(`const e = document.querySelector('#add-reminder [name=due]');
      e.value = '2099-01-01T09:00'; e.dispatchEvent(new Event('input', { bubbles: true }))`);
    await click('#new-early [data-days="7"]');
    await click('#add-reminder button');
    await until('added', () => seen('.reminder [data-days="7"]:checked'));
    await js(`window.widget.dispatch({ type: 'reminder/add', title: 'Pay bill', dueAt: Date.now() - 1000 })`);
    await until('ringing', () => seen('.reminder.ringing'));
    assert.equal(toasts[0].options.title, 'Pay bill');
    assert.equal(await bubble.webContents.executeJavaScript(`document.getElementById('badge').textContent`), '1');
    await picture('reminders');
    await press('Snooze 10 min');
    await until('snoozed', async () => !(await seen('.reminder.ringing')));
    await press('Done');
    await until('done', () => seen('.reminder.done'));
  });
  await check('search finds items in every section', async () => {
    await type('#search', 'groc');
    await until('results', async () => (await seen('#checklists .card')) && !(await seen('#notes .card')));
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  });
  await check('pin, themes and start with Windows', async () => {
    assert.equal(panel.isAlwaysOnTop(), true);
    await click('#pin');
    await until('unpinned', () => !panel.isAlwaysOnTop());
    const colour = () => js('return getComputedStyle(document.body).backgroundColor');
    await click('#settings-button');
    await click('#tab-notes');
    for (const theme of ['ocean', 'forest', 'rose', 'midnight', 'sunset', 'dark']) {
      const previous = await colour();
      await click(`#themes [data-theme=${theme}]`);
      await until(`${theme} colours`, async () => (await colour()) !== previous);
      assert.equal(await bubble.webContents.executeJavaScript('document.documentElement.dataset.theme'), theme);
      await picture(`theme-${theme}`);
    }
    await click('#autostart');
    await until('autostart', () => app.fakeLogin === true);
  });
  await check('icon: ready-made, then an uploaded picture cropped to a circle', async () => {
    const button = (code) => bubble.webContents.executeJavaScript(code);
    await click('#icons [data-icon=heart]');
    await until('heart', () => js(`return document.querySelector('#icons [aria-pressed=true]')?.dataset.icon === 'heart'`));
    await js(`const c = document.createElement('canvas'); c.width = 400; c.height = 200;
      const x = c.getContext('2d'); x.fillStyle = 'red'; x.fillRect(0, 0, 400, 200);
      x.fillStyle = 'lime'; x.fillRect(100, 0, 200, 200);
      c.toBlob((b) => { const d = new DataTransfer(); d.items.add(new File([b], 'p.png', { type: 'image/png' }));
        const i = document.querySelector('#picture'); i.files = d.files; i.dispatchEvent(new Event('change')); });`);
    await until('picture on the button', () => button(`(() => { const i = document.querySelector('img'); return !i.hidden && i.naturalWidth === 256; })()`));
    const saved = electron.nativeImage.createFromPath(path.join(temp, 'data', 'icons', 'custom.png')).toBitmap();
    const pixel = (x, y) => [...saved.subarray((y * 256 + x) * 4, (y * 256 + x) * 4 + 4)]; // blue, green, red, alpha
    assert.equal(pixel(2, 2)[3], 0, 'corner should be transparent');
    assert.deepEqual(pixel(128, 128), [0, 255, 0, 255]);
    assert.deepEqual(pixel(6, 128), [0, 255, 0, 255], 'only the centre square should be used');
    await picture('settings');
  });
  await check('everything is saved', async () => {
    await sleep(500);
    const saved = JSON.parse(fs.readFileSync(path.join(temp, 'data', 'data.json'), 'utf8'));
    assert.deepEqual([saved.notes.length, saved.checklists.length, saved.reminders.length], [2, 1, 2]);
  });
  await check('nothing was ever shown, and no page errors', () => {
    assert.ok(windows.every((w) => !electron.BrowserWindow.prototype.isVisible.call(w)));
    assert.deepEqual(problems, []);
  });
}

setTimeout(() => { console.log('FAIL  took longer than 50 seconds'); app.exit(1); }, 50_000);
main().catch((err) => { failed++; console.log(`FAIL  ${err.stack}`); }).finally(() => {
  console.log(failed ? `${failed} failed` : 'all passed');
  app.exit(failed ? 1 : 0);
});
app.on('quit', () => { try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* in use */ } });

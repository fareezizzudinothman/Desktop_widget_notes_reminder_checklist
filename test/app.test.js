'use strict';
// Runs the real main-process wiring against a fake Electron. No window is opened.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { start, DATA_DIR } = require('../src/app');

async function launch(t, { data, lock = true, notifications = true, login = {}, motion = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sticky-app-'));
  if (data) fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify(data));
  t.mock.timers.enable({ apis: ['setInterval'] });
  const h = { dir, windows: [], toasts: [], cursor: { x: 0, y: 0 }, login, handlers: {}, quit: 0,
    area: { x: 0, y: 0, width: 1920, height: 1040 }, shortcut: null, menu: null, capture: 'panel' };

  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.bounds = { x: options.x ?? 0, y: options.y ?? 0, width: options.width, height: options.height };
      this.visible = false;
      this.top = options.alwaysOnTop;
      this.sent = [];
      this.webContents = Object.assign(new EventEmitter(), {
        setWindowOpenHandler() {}, send: (...a) => this.sent.push(a), capturePage: async () => image(h.capture) });
      h.windows.push(this);
    }
    loadFile(f) { assert.ok(fs.existsSync(f)); }
    show() { this.visible = true; }
    showInactive() { this.visible = true; }
    hide() { this.visible = false; }
    focus() {}
    isVisible() { return this.visible; }
    getBounds() { return { ...this.bounds }; }
    setBounds(b) { Object.assign(this.bounds, b); }
    setAlwaysOnTop(v) { this.top = v; }
    setOpacity(v) { this.opacity = v; }
    setIgnoreMouseEvents(v) { this.clickThrough = v; }
    moveTop() {}
  }
  class Notification extends EventEmitter {
    static isSupported() { return notifications; }
    constructor(o) { super(); this.o = o; h.toasts.push(this); }
    show() { this.shown = true; }
    close() { this.closed = true; }
  }
  class Tray extends EventEmitter {
    constructor(icon) { super(); assert.ok(fs.existsSync(icon)); h.tray = this; }
    setToolTip() {}
    setContextMenu(m) { h.menu = m; }
    setImage(i) { h.trayImage = i; }
  }
  const display = () => ({ workArea: h.area });
  h.app = Object.assign(new EventEmitter(), {
    isPackaged: false, requestSingleInstanceLock: () => lock, whenReady: async () => {},
    quit: () => { h.quit++; h.app.emit('before-quit'); }, getPath: () => dir, setAppUserModelId() {},
    // Like Windows, an entry only counts as on when it is read with the same arguments.
    getLoginItemSettings: (s) => ({ openAtLogin: h.login.openAtLogin === true && String(h.login.args) === String(s.args) }),
    setLoginItemSettings: (s) => { h.login = s; },
  });
  h.ipc = new EventEmitter();
  h.ipc.handle = (name, fn) => { h.handlers[name] = fn; };
  h.nativeTheme = {};
  h.screen = Object.assign(new EventEmitter(), {
    getCursorScreenPoint: () => ({ ...h.cursor }), getPrimaryDisplay: display,
    getDisplayMatching: display, getDisplayNearestPoint: display });
  h.power = new EventEmitter();
  t.after(() => { h.app.emit('before-quit'); fs.rmSync(dir, { recursive: true, force: true }); });

  await start({ app: h.app, BrowserWindow, Notification, Tray, Menu: { buildFromTemplate: (x) => x },
    nativeImage: { createFromPath: (f) => image(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''),
      createFromDataURL: (u) => image(Buffer.from(u.split(',')[1], 'base64').toString()) },
    clipboard: { writeText: (text) => { h.copied = text; } },
    systemPreferences: { getAnimationSettings: () => ({ prefersReducedMotion: !motion }) },
    dialog: { showErrorBox() {} }, ipcMain: h.ipc, nativeTheme: h.nativeTheme, powerMonitor: h.power,
    screen: h.screen, shell: { writeShortcutLink: (...a) => { h.shortcut = a; return true; } } }, { dataDir: dir });
  [h.bubble, h.panel, h.effect] = h.windows;
  h.dispatch = (action) => h.handlers.dispatch({}, action);
  h.drag = (...points) => {
    h.ipc.emit('bubble-drag', {}, 'start');
    for (const p of points) { h.cursor = p; h.ipc.emit('bubble-drag', {}, 'move'); }
    h.ipc.emit('bubble-drag', {}, 'end');
  };
  return h;
}
// Stands in for nativeImage; the "picture" is just its text.
const image = (text) => ({ text, isEmpty: () => !text, resize: () => image(text),
  toPNG: () => Buffer.from(text), toDataURL: () => png(text) });
const png = (text) => `data:image/png;base64,${Buffer.from(text).toString('base64')}`;
const overdue = (o = {}) => ({ id: 'r1', title: 'Pay bill', dueAt: Date.now() - 1000, repeat: 'none', ...o });

test('data is kept in the data folder of the project', () => {
  assert.equal(DATA_DIR, path.join(__dirname, '..', 'data'));
});

test('starts with only the button showing', async (t) => {
  const h = await launch(t);
  h.bubble.emit('ready-to-show');
  assert.equal(h.bubble.visible, true);
  assert.equal(h.bubble.top, true);
  assert.equal(h.panel.visible, false);
});

test('click shows then hides the panel; a tiny wobble is still a click', async (t) => {
  const h = await launch(t);
  h.drag({ x: 2, y: 2 });
  assert.equal(h.panel.visible, true);
  h.drag();
  assert.equal(h.panel.visible, false);
});

test('drag moves the button, stays on screen, is remembered, and does not toggle', async (t) => {
  const h = await launch(t);
  h.drag({ x: -500, y: 100 }, { x: -9000, y: -9000 });
  assert.equal(h.panel.visible, false);
  assert.deepEqual(h.bubble.getBounds(), { x: 0, y: 0, width: 64, height: 64 });
  h.app.quit();
  const saved = JSON.parse(fs.readFileSync(path.join(h.dir, 'data.json'), 'utf8'));
  assert.deepEqual(saved.settings.bubble, { x: 0, y: 0 });
});

test('an open panel follows the button', async (t) => {
  const h = await launch(t);
  h.drag();
  const before = h.panel.getBounds();
  h.drag({ x: -600, y: 50 });
  assert.notDeepEqual(h.panel.getBounds(), before);
});

test('a saved position outside the screen is pulled back', async (t) => {
  const h = await launch(t, { data: { settings: { bubble: { x: 5000, y: 5000 } } } });
  assert.deepEqual([h.bubble.bounds.x, h.bubble.bounds.y], [1920 - 64, 1040 - 64]);
  h.area = { x: 0, y: 0, width: 1000, height: 700 };
  h.screen.emit('display-metrics-changed');
  assert.deepEqual([h.bubble.bounds.x, h.bubble.bounds.y], [936, 636]);
});

test('pin and theme apply immediately', async (t) => {
  const h = await launch(t);
  h.dispatch({ type: 'settings/pin', pinned: false });
  assert.equal(h.panel.top, false);
  h.dispatch({ type: 'settings/theme', theme: 'dark' });
  assert.equal(h.nativeTheme.themeSource, 'dark');
  h.dispatch({ type: 'settings/theme', theme: 'ocean' });
  assert.equal(h.nativeTheme.themeSource, 'light');
  assert.ok(h.bubble.sent.some(([c, v]) => c === 'theme' && v === 'ocean'));
});

test('a startup entry saved with extra quotes is repaired', async (t) => {
  const root = path.join(__dirname, '..');
  const h = await launch(t, { login: { openAtLogin: true, args: [`"${root}"`] } });
  assert.deepEqual(h.login.args, [root]);
  assert.equal(h.handlers.state().autostart, true);
});

test('start with Windows is off by default and can be switched', async (t) => {
  const h = await launch(t);
  assert.equal(h.handlers.state().autostart, false);
  assert.equal(h.handlers.autostart({}, true).autostart, true);
  assert.deepEqual(h.login.args, [path.join(__dirname, '..')]); // no quotes: Electron adds them
  assert.equal(h.menu.find((m) => m.label === 'Start with Windows').checked, true);
});

test('copy puts note text on the clipboard and ignores anything else', async (t) => {
  const h = await launch(t);
  h.ipc.emit('copy', {}, 'line 1\nline 2');
  for (const bad of ['  ', null, { a: 1 }]) h.ipc.emit('copy', {}, bad);
  assert.equal(h.copied, 'line 1\nline 2');
});

test('icon: ready-made and own picture reach the button, tray and disk', async (t) => {
  const h = await launch(t);
  const icon = () => h.bubble.sent.filter(([c]) => c === 'icon').at(-1)[1];
  assert.deepEqual(icon(), { name: 'note', picture: null });
  assert.equal(h.handlers.icon({}, 'custom', png('cat photo')), true);
  assert.deepEqual(icon(), { name: 'custom', picture: png('cat photo') });
  assert.equal(h.trayImage.text, 'cat photo');
  assert.equal(h.handlers.icon({}, 'star', png('star')), true);
  assert.deepEqual(icon(), { name: 'star', picture: png('cat photo') }); // the picture is kept
  assert.equal(h.handlers.icon({}, 'custom'), true);
  assert.equal(h.trayImage.text, 'cat photo');
  h.app.quit();
  assert.equal(JSON.parse(fs.readFileSync(path.join(h.dir, 'data.json'), 'utf8')).settings.icon, 'custom');
});

test('icon: bad names and bad pictures are refused', async (t) => {
  const h = await launch(t);
  for (const args of [['../../evil', png('x')], ['constructor', png('x')], ['custom', 'data:text/html,hi'],
    ['custom', png('')], ['custom', { a: 1 }], ['custom', png('x'.repeat(3_000_000))], ['custom']]) {
    assert.equal(h.handlers.icon({}, ...args), false);
  }
  assert.equal(fs.existsSync(path.join(h.dir, 'icons')), false);
});

test('icon: a missing picture falls back to the note icon', async (t) => {
  const h = await launch(t, { data: { settings: { icon: 'custom' } } });
  assert.equal(h.bubble.sent.find(([c]) => c === 'icon')[1].name, 'note');
});

test('tray toggles the panel and closing hides instead of quitting', async (t) => {
  const h = await launch(t);
  h.tray.emit('click');
  assert.equal(h.panel.visible, true);
  let prevented = false;
  h.panel.emit('close', { preventDefault: () => { prevented = true; } });
  assert.ok(prevented);
  assert.equal(h.panel.visible, false);
  h.menu.find((m) => m.label === 'Quit').click();
  assert.equal(h.quit, 1);
});

test('a due reminder notifies once, badges the button, and clears when done', async (t) => {
  const h = await launch(t, { data: { reminders: [overdue()] } });
  t.mock.timers.tick(20_000);
  assert.equal(h.toasts.length, 1);
  assert.ok(h.toasts[0].shown);
  assert.deepEqual(h.bubble.sent.at(-1), ['ringing', 1]);
  h.toasts[0].emit('click');
  assert.equal(h.panel.visible, true);
  assert.ok(h.panel.sent.some(([c]) => c === 'show-reminders'));
  h.dispatch({ type: 'reminder/complete', id: 'r1' });
  assert.equal(h.toasts[0].closed, true);
  assert.deepEqual(h.bubble.sent.at(-1), ['ringing', 0]);
});

test('reminders added while running fire from the timer', async (t) => {
  const h = await launch(t);
  h.dispatch({ type: 'reminder/add', title: 'Now', dueAt: Date.now() - 1 });
  assert.equal(h.toasts.length, 0);
  t.mock.timers.tick(5000);
  assert.equal(h.toasts.length, 1);
});

test('if Windows cannot notify, the panel opens instead', async (t) => {
  const a = await launch(t, { data: { reminders: [overdue()] }, notifications: false });
  assert.equal(a.panel.visible, true);
});

test('creates the Start menu shortcut notifications need', async (t) => {
  const h = await launch(t);
  assert.equal(h.shortcut[2].appUserModelId, 'com.stickywidget.app');
});

test('a second copy quits without opening windows', async (t) => {
  const h = await launch(t, { lock: false });
  assert.equal(h.windows.length, 0);
  assert.equal(h.quit, 1);
});

test('an early alert says how long is left', async (t) => {
  const due = new Date();
  due.setDate(due.getDate() + 7);
  const h = await launch(t, { data: { reminders: [{ id: 'r', title: 'Rent', dueAt: due.getTime() - 1000, early: [7] }] } });
  assert.equal(h.toasts.length, 1);
  assert.match(h.toasts[0].o.body, /^Due in 7 days/);
  const shown = h.toasts[0].o.body.includes(String(due.getFullYear()));
  assert.equal(shown, due.getFullYear() !== new Date().getFullYear());
});

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const lastRun = (h) => h.effect.sent.filter(([c]) => c === 'play').at(-1)?.[1];

test('animation: opening shows the real panel only when it ends', async (t) => {
  const h = await launch(t, { motion: true });
  assert.equal(h.effect.clickThrough, true);
  h.drag();
  assert.deepEqual([h.panel.visible, h.panel.opacity], [true, 0]);
  await wait();
  const play = lastRun(h);
  assert.equal(play.opening, true);
  assert.equal(h.effect.visible, true);
  h.ipc.emit('effect', {}, play.run + 1, 'done'); // not this animation
  assert.equal(h.panel.opacity, 0);
  h.ipc.emit('effect', {}, play.run, 'ready');
  h.ipc.emit('effect', {}, play.run, 'done');
  assert.equal(h.panel.opacity, 1);
  await wait(90);
  assert.equal(h.effect.visible, false);

  h.drag();
  await wait();
  assert.equal(h.panel.visible, true); // until the picture covers it
  h.ipc.emit('effect', {}, lastRun(h).run, 'ready');
  assert.equal(h.panel.visible, false);
  h.ipc.emit('effect', {}, lastRun(h).run, 'done');
  await wait(90);
  assert.equal(h.effect.visible, false);
});

test('animation: clicking again or dragging midway always ends in the right state', async (t) => {
  const h = await launch(t, { motion: true });
  h.drag();
  await wait();
  h.drag(); // close while opening
  await wait();
  assert.equal(lastRun(h).opening, false);
  h.drag({ x: 300, y: 0 }); // move while closing
  assert.deepEqual([h.panel.visible, h.effect.visible], [false, false]);
  h.drag();
  h.drag({ x: 100, y: 0 }); // move while opening
  assert.deepEqual([h.panel.visible, h.panel.opacity, h.effect.visible], [true, 1, false]);
});

test('animation: a panel that cannot be captured still opens', async (t) => {
  const h = await launch(t, { motion: true });
  h.capture = '';
  h.drag();
  await wait(250);
  assert.deepEqual([h.panel.visible, h.panel.opacity, h.effect.visible], [true, 1, false]);
});

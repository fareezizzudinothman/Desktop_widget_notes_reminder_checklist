'use strict';
// Main-process wiring. Electron is passed in so tests can use a fake one.
const fs = require('node:fs');
const path = require('node:path');
const { isIcon, reduce } = require('./core/actions');
const { tick } = require('./core/reminders');
const { THEMES } = require('./core/themes');
const { Store } = require('./core/store');
const { BUBBLE, clampBubble, defaultBubble, effectArea, placePanel } = require('./core/placement');

const ROOT = path.join(__dirname, '..');
const ASSETS = path.join(ROOT, 'assets');
const DATA_DIR = path.join(ROOT, 'data'); // the user's notes live inside the project folder
const APP_ID = 'com.stickywidget.app';
const TICK_MS = 5000;
const EFFECT_LIMIT_MS = 1500; // if the animation stalls, carry on without it
const CLICK_SLOP = 5; // moving less than this is a click, not a drag

function start(electron, { dataDir = DATA_DIR } = {}) {
  const { app, BrowserWindow, Menu, Notification, Tray, clipboard, dialog, ipcMain, nativeImage, nativeTheme, powerMonitor,
    screen, shell, systemPreferences } = electron;

  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  let store;
  let bubble;
  let panel;
  let effect; // see-through window that plays the open and close animation
  let isOpen = false; // what the user asked for; the panel window itself lags during the animation
  let playing = null;
  let runs = 0;
  let tray;
  let drag = null;
  let quitting = false;
  const notifications = new Map(); // keeps them alive until handled

  // --- start with Windows ---
  // Electron quotes the arguments itself. Adding quotes here breaks the path at sign-in.
  const loginItem = (folder = ROOT) => ({
    path: process.execPath,
    args: app.isPackaged ? [] : [folder],
  });
  const getAutostart = () => app.getLoginItemSettings(loginItem()).openAtLogin;
  function setAutostart(on) {
    app.setLoginItemSettings({ ...loginItem(), openAtLogin: on === true });
    refreshTray();
    pushState();
  }

  // Earlier versions saved the folder with extra quotes, so Windows could not start it.
  function repairAutostart() {
    if (app.isPackaged || !app.getLoginItemSettings(loginItem(`"${ROOT}"`)).openAtLogin) return;
    app.setLoginItemSettings({ ...loginItem(), openAtLogin: true });
  }

  // --- state ---
  const view = () => ({ ...store.state, autostart: getAutostart() });
  const ringingCount = () => store.state.reminders.filter((r) => r.ringing).length;

  function pushState() {
    panel.webContents.send('state', view());
    bubble.webContents.send('ringing', ringingCount());
  }

  function applySettings() {
    const { theme } = store.state.settings;
    nativeTheme.themeSource = THEMES[theme];
    bubble.webContents.send('theme', theme);
    panel.setAlwaysOnTop(store.state.settings.pinned);
  }

  function dispatch(action) {
    store.set(reduce(store.state, action));
    applySettings();
    for (const [id, n] of notifications) {
      if (!store.state.reminders.some((r) => r.id === id && r.ringing)) {
        n.close();
        notifications.delete(id);
      }
    }
    bubble.webContents.send('ringing', ringingCount());
    return view();
  }

  // --- icon ---
  // Each chosen icon is kept as data/icons/<name>.png, so the user's picture survives trying others.
  const iconFile = (name) => path.join(dataDir, 'icons', `${name}.png`);

  function applyIcon() {
    const picture = nativeImage.createFromPath(iconFile('custom'));
    const hasPicture = !picture.isEmpty();
    let name = store.state.settings.icon;
    if (name === 'custom' && !hasPicture) name = 'note';
    const image = nativeImage.createFromPath(iconFile(name));
    tray.setImage(image.isEmpty()
      ? path.join(ASSETS, 'tray.png')
      : image.resize({ width: 32, height: 32, quality: 'best' }));
    const icon = { name, picture: hasPicture ? picture.toDataURL() : null };
    for (const win of [bubble, panel]) win.webContents.send('icon', icon);
  }

  // `png` is drawn by the panel. Without it, the already saved picture is used again.
  function setIcon(name, png) {
    if (!isIcon(name)) return false;
    try {
      if (png) {
        if (typeof png !== 'string' || png.length > 3_000_000 || !png.startsWith('data:image/png;base64,')) return false;
        const image = nativeImage.createFromDataURL(png);
        if (image.isEmpty()) return false;
        fs.mkdirSync(path.dirname(iconFile(name)), { recursive: true });
        fs.writeFileSync(iconFile(name), image.toPNG());
      } else if (!fs.existsSync(iconFile(name))) return false;
    } catch (err) {
      console.error(err);
      return false;
    }
    saveSettings({ icon: name });
    applyIcon();
    return true;
  }

  const saveSettings = (patch) =>
    store.set({ ...store.state, settings: { ...store.state.settings, ...patch } });

  // --- windows ---
  function bubbleArea() {
    return screen.getDisplayMatching(bubble.getBounds()).workArea;
  }

  function moveBubble(pos, area) {
    playing?.finish(); // the animation is aimed at the old place
    const p = area ? clampBubble(pos, area) : pos;
    // Always pass the size: moving alone can grow windows on scaled displays.
    bubble.setBounds({ x: Math.round(p.x), y: Math.round(p.y), width: BUBBLE, height: BUBBLE });
    if (isOpen) positionPanel();
  }

  function positionPanel() {
    panel.setBounds(placePanel(bubble.getBounds(), store.state.settings.panel, bubbleArea()));
  }

  function showPanel({ focus = true } = {}) {
    if (!isOpen) {
      playing?.finish();
      isOpen = true;
      positionPanel();
      // Open but see-through until the animation ends, so typing works at once.
      panel.setOpacity(0);
      if (focus) panel.show();
      else panel.showInactive();
      animate(true, { onEnd: () => panel.setOpacity(1) });
    }
    if (focus) panel.focus();
  }

  function hidePanel() {
    if (!isOpen) return;
    playing?.finish();
    isOpen = false;
    const hide = () => {
      panel.setOpacity(0); // skips the fade Windows adds
      panel.hide();
    };
    animate(false, { onReady: hide, onEnd: hide });
  }

  function togglePanel() {
    if (isOpen) hidePanel();
    else showPanel();
  }

  // Plays the animation with a picture of the panel. `onEnd` always runs, even if it is cut short.
  function animate(opening, { onReady, onEnd }) {
    if (systemPreferences.getAnimationSettings().prefersReducedMotion) {
      onEnd();
      return;
    }
    const run = ++runs;
    const active = () => playing?.run === run;
    const timer = setTimeout(() => active() && playing.finish(), EFFECT_LIMIT_MS);
    playing = {
      run,
      onReady,
      finish(played = false) {
        playing = null;
        clearTimeout(timer);
        onEnd();
        // After opening, the last frame stays a moment so there is no gap before the real panel.
        if (played) setTimeout(() => { if (!playing && !quitting) effect.hide(); }, 60);
        else effect.hide();
      },
    };
    capturePanel(active).then((image) => {
      if (!active()) return;
      if (!image) {
        playing.finish();
        return;
      }
      const { bounds, ...places } = effectArea(panel.getBounds(), bubble.getBounds());
      effect.setBounds(bounds);
      effect.showInactive();
      bubble.moveTop(); // the panel goes in behind the button
      effect.webContents.send('play', { run, opening, picture: image.toDataURL(), size: bounds, ...places });
    });
  }

  // A panel that has only just been shown may need a moment before it can be captured.
  async function capturePanel(active) {
    for (let tries = 0; tries < 4 && active(); tries++) {
      try {
        const image = await panel.webContents.capturePage();
        if (!image.isEmpty()) return image;
      } catch { /* not drawn yet */ }
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    return null;
  }

  function onEffect(run, phase) {
    if (playing?.run !== run) return;
    if (phase === 'ready') playing.onReady?.();
    if (phase === 'done') playing.finish(true);
  }

  function resetBubble() {
    const area = screen.getPrimaryDisplay().workArea;
    moveBubble(defaultBubble(area), area);
    saveSettings({ bubble: null });
  }

  function createWindow(page, options) {
    const win = new BrowserWindow({
      show: false,
      frame: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      icon: path.join(ASSETS, 'icon.ico'),
      ...options,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.on('close', (e) => {
      if (quitting) return;
      e.preventDefault();
      if (win === panel) hidePanel();
    });
    win.on('session-end', () => store.flush());
    win.loadFile(path.join(__dirname, 'renderer', page));
    return win;
  }

  function createWindows() {
    const { settings } = store.state;
    const saved = settings.bubble;
    const display = saved ? screen.getDisplayNearestPoint(saved) : screen.getPrimaryDisplay();
    const pos = clampBubble(saved || defaultBubble(display.workArea), display.workArea);

    bubble = createWindow('bubble.html', {
      ...pos,
      width: BUBBLE,
      height: BUBBLE,
      transparent: true,
      hasShadow: false,
      resizable: false,
      minimizable: false,
      focusable: false, // clicking it must not take focus from what you are typing in
      alwaysOnTop: true,
    });
    panel = createWindow('panel.html', {
      ...settings.panel,
      minWidth: 300,
      minHeight: 360,
      minimizable: false,
      alwaysOnTop: settings.pinned,
    });
    effect = createWindow('effect.html', {
      width: BUBBLE,
      height: BUBBLE,
      transparent: true,
      hasShadow: false,
      resizable: false,
      minimizable: false,
      focusable: false,
      alwaysOnTop: true,
    });
    effect.setIgnoreMouseEvents(true); // clicks go through to whatever is underneath
    bubble.once('ready-to-show', () => bubble.showInactive());
    panel.on('resized', () => {
      const { width, height } = panel.getBounds();
      saveSettings({ panel: { width, height } });
    });
  }

  function onDrag(phase) {
    const cursor = screen.getCursorScreenPoint();
    if (phase === 'start') {
      drag = { cursor, origin: bubble.getBounds(), moved: false };
      return;
    }
    if (!drag) return;
    const dx = cursor.x - drag.cursor.x;
    const dy = cursor.y - drag.cursor.y;
    if (Math.hypot(dx, dy) >= CLICK_SLOP) drag.moved = true;
    if (drag.moved) moveBubble({ x: drag.origin.x + dx, y: drag.origin.y + dy });
    if (phase === 'move') return;

    const { moved } = drag;
    drag = null;
    if (moved) {
      moveBubble(bubble.getBounds(), bubbleArea());
      const { x, y } = bubble.getBounds();
      saveSettings({ bubble: { x, y } });
    } else if (phase === 'end') togglePanel();
  }

  // --- tray ---
  function refreshTray() {
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Show or hide panel', click: togglePanel },
      { label: 'Bring button back to screen', click: resetBubble },
      { type: 'separator' },
      { label: 'Start with Windows', type: 'checkbox', checked: getAutostart(),
        click: (item) => setAutostart(item.checked) },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]));
  }

  // --- reminders ---
  function alertText({ dueAt }) {
    if (dueAt <= Date.now()) return 'Click to snooze or mark as done';
    const midnight = (ms) => new Date(ms).setHours(0, 0, 0, 0);
    const days = Math.round((midnight(dueAt) - midnight(Date.now())) / 86_400_000);
    const left = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
    const year = new Date(dueAt).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' };
    const date = new Date(dueAt).toLocaleString([], { day: 'numeric', month: 'short', ...year, hour: 'numeric', minute: '2-digit' });
    return `Due ${left} (${date})`;
  }

  function alertReminder(reminder) {
    // The badge on the button always shows; the Windows notification is on top of that.
    const fallback = () => {
      showPanel({ focus: false });
    };
    if (!Notification.isSupported()) {
      fallback();
      return;
    }
    notifications.get(reminder.id)?.close();
    const n = new Notification({
      title: reminder.title,
      body: alertText(reminder),
      icon: [iconFile(store.state.settings.icon), path.join(ASSETS, 'icon.png')].find((f) => fs.existsSync(f)),
    });
    n.on('click', () => {
      showPanel();
      panel.webContents.send('show-reminders');
    });
    n.on('failed', fallback);
    notifications.set(reminder.id, n);
    n.show();
  }

  function checkReminders() {
    const { reminders, fired } = tick(store.state.reminders, Date.now());
    if (!fired.length) return;
    store.set({ ...store.state, reminders });
    pushState();
    fired.forEach(alertReminder);
  }

  // Windows only shows notifications for apps with a Start menu shortcut.
  // An installer would create it; when run from the folder we do it here.
  function ensureShortcut() {
    if (app.isPackaged) return;
    const link = path.join(app.getPath('appData'),
      'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Sticky Widget.lnk');
    shell.writeShortcutLink(link, 'create', {
      target: process.execPath,
      args: `"${ROOT}"`,
      cwd: ROOT,
      icon: path.join(ASSETS, 'icon.ico'),
      iconIndex: 0,
      appUserModelId: APP_ID,
      description: 'Notes, checklists and reminders',
    });
  }

  // --- lifecycle ---
  app.on('second-instance', () => panel && showPanel());
  app.on('window-all-closed', () => {});
  app.on('before-quit', () => {
    quitting = true;
    playing = null;
    store?.flush();
  });

  return app.whenReady().then(() => {
    app.setAppUserModelId(APP_ID);
    try {
      store = new Store(path.join(dataDir, 'data.json'));
    } catch (err) {
      dialog.showErrorBox('Sticky Widget', `Your notes could not be opened.\n\n${err.message}`);
      app.quit();
      return;
    }
    ensureShortcut();
    repairAutostart();
    createWindows();
    applySettings();

    tray = new Tray(path.join(ASSETS, 'tray.png'));
    tray.setToolTip('Sticky Widget');
    tray.on('click', togglePanel);
    refreshTray();
    applyIcon();

    ipcMain.handle('icon', (_e, name, png) => setIcon(name, png));
    ipcMain.handle('state', view);
    ipcMain.handle('dispatch', (_e, action) => dispatch(action));
    ipcMain.handle('autostart', (_e, on) => {
      setAutostart(on);
      return view();
    });
    ipcMain.on('copy', (_e, text) => {
      if (typeof text === 'string' && text.trim()) clipboard.writeText(text);
    });
    ipcMain.on('hide-panel', hidePanel);
    ipcMain.on('effect', (_e, run, phase) => onEffect(run, phase));
    ipcMain.on('bubble-drag', (_e, phase) => onDrag(phase));
    panel.webContents.on('did-finish-load', applyIcon);
    bubble.webContents.on('did-finish-load', () => {
      applyIcon();
      applySettings();
      bubble.webContents.send('ringing', ringingCount());
    });

    const keepOnScreen = () => moveBubble(bubble.getBounds(), bubbleArea());
    screen.on('display-removed', keepOnScreen);
    screen.on('display-metrics-changed', keepOnScreen);

    checkReminders();
    setInterval(checkReminders, TICK_MS);
    powerMonitor.on('resume', checkReminders);
  });
}

module.exports = { start, DATA_DIR };

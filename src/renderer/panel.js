'use strict';
// Draws the panel from the state held by the main process. User text is only ever
// inserted with textContent/value, never as HTML.
// Not named `widget`: contextBridge fixes that global name, and redeclaring it stops the script.
const api = window.widget;
const $ = (selector) => document.querySelector(selector);
const COLORS = ['yellow', 'pink', 'blue', 'green', 'purple'];
const LISTS = ['notes', 'checklists', 'reminders'];
const THEMES = { system: 'Auto', light: 'Light', dark: 'Dark', ocean: 'Ocean', forest: 'Forest',
  rose: 'Rose', midnight: 'Midnight', sunset: 'Sunset' };
// Days before the due time. The rules match core/reminders.js.
const EARLY = { 30: '30 days', 7: '1 week', 1: '1 day' };
const SHORTEST_GAP = { none: Infinity, daily: 1, weekly: 7, monthly: 28 };
const UNDO_MS = 7000;

let state = null;
let tab = 'notes';
let query = '';
let latest = 0; // only the newest reply from the main process is used
let needsRedraw = false;
let undo = null;
let undoTimer;

// --- helpers ---
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

function drawing(path) {
  const make = (tag) => document.createElementNS('http://www.w3.org/2000/svg', tag);
  const svg = make('svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(make('path'));
  svg.firstChild.setAttribute('d', path);
  return svg;
}
const COPY = 'M9 9h10v11H9zM15 9V4H5v11h4';

// `key` identifies the control so focus survives a redraw.
const button = (label, key, onclick, className = 'quiet') =>
  el('button', { type: 'button', textContent: label, className, onclick, 'data-key': key });

async function send(action, { redraw = true } = {}) {
  const ticket = ++latest;
  needsRedraw ||= redraw;
  const next = await api.dispatch(action);
  if (ticket !== latest) return;
  state = next;
  if (needsRedraw) render();
}

const matches = (text) => text.toLocaleLowerCase().includes(query);
const pad = (n) => String(n).padStart(2, '0');
const localInput = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
// The year is only shown when it is not this year.
const when = (ms) => {
  const d = new Date(ms);
  const year = d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' };
  return d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', ...year, hour: 'numeric', minute: '2-digit' });
};

function remove(list, entry, message) {
  const index = state[list].findIndex((x) => x.id === entry.id);
  undo = { type: 'restore', list, entry: state[list][index], index };
  $('#undo span').textContent = message;
  $('#undo').hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, UNDO_MS);
  return send({ type: 'delete', list, id: entry.id });
}

function hideUndo() {
  undo = null;
  $('#undo').hidden = true;
}

// --- cards ---
function copyButton(id) {
  const b = el('button', { type: 'button', className: 'quiet copy', title: 'Copy note', 'aria-label': 'Copy note',
    'data-key': `copy-${id}` }, drawing(COPY));
  const show = (label, path) => {
    b.title = label;
    b.setAttribute('aria-label', label);
    b.replaceChildren(drawing(path));
  };
  b.addEventListener('click', () => {
    const { text } = state.notes.find((n) => n.id === id);
    if (!text.trim()) return;
    api.copy(text);
    show('Copied', ICONS.check.path);
    setTimeout(() => show('Copy note', COPY), 1500);
  });
  return b;
}

function noteCard(note) {
  const text = el('textarea', {
    value: note.text, placeholder: 'Write something…', maxLength: 20000,
    'aria-label': 'Note text', 'data-key': `note-${note.id}`,
    oninput: (e) => {
      // Keep the local copy current so a redraw never shows older text.
      state.notes.find((n) => n.id === note.id).text = e.target.value;
      send({ type: 'note/text', id: note.id, text: e.target.value }, { redraw: false });
    },
  });
  const swatches = COLORS.map((color) => el('button', {
    type: 'button', className: `swatch ${color}`, title: color,
    'aria-label': `Make note ${color}`, 'aria-pressed': String(note.color === color),
    'data-key': `color-${note.id}-${color}`,
    onclick: () => send({ type: 'note/color', id: note.id, color }),
  }));
  return el('article', { className: `card note ${note.color}` }, text,
    el('div', { className: 'bar' }, ...swatches, el('span', { className: 'grow' }),
      copyButton(note.id),
      button('Delete', `del-${note.id}`, () => remove('notes', note, 'Note deleted'))));
}

function checklistCard(list) {
  const done = list.items.filter((i) => i.done).length;
  const items = list.items.map((item) =>
    el('div', { className: item.done ? 'item done' : 'item' },
      el('label', {},
        el('input', { type: 'checkbox', checked: item.done, 'data-key': `item-${item.id}`,
          onchange: () => send({ type: 'item/toggle', id: list.id, itemId: item.id }) }),
        el('span', { textContent: item.text })),
      el('button', { type: 'button', className: 'quiet', textContent: '×',
        'aria-label': `Remove ${item.text}`, 'data-key': `del-${item.id}`,
        onclick: () => send({ type: 'item/delete', id: list.id, itemId: item.id }) })));
  const input = el('input', { maxLength: 200, placeholder: 'Add item', autocomplete: 'off',
    'aria-label': `Add item to ${list.title}`, 'data-key': `add-${list.id}` });
  return el('article', { className: 'card' },
    el('div', { className: 'bar' },
      el('input', { className: 'check-title', value: list.title, maxLength: 200,
        'aria-label': 'Checklist name', 'data-key': `title-${list.id}`,
        oninput: (e) => {
          state.checklists.find((c) => c.id === list.id).title = e.target.value;
          send({ type: 'checklist/title', id: list.id, title: e.target.value }, { redraw: false });
        } }),
      el('span', { className: 'progress', textContent: `${done} of ${list.items.length}` }),
      button('Delete list', `del-${list.id}`, () => remove('checklists', list, 'Checklist deleted'), 'outlined')),
    ...items,
    el('form', { className: 'row keep', onsubmit: (e) => {
      e.preventDefault();
      const text = input.value;
      input.value = '';
      send({ type: 'item/add', id: list.id, text });
    } }, input, el('button', { type: 'submit', className: 'primary', textContent: 'Add' })),
    ...(done ? [el('div', { className: 'bar' }, el('span', { className: 'grow' }),
      button('Clear done', `clear-${list.id}`, () => send({ type: 'checklist/clear-done', id: list.id })))] : []));
}

// Says which ticked alerts will not come, or only come once. Nothing is greyed out.
function earlyHint(picked, { dueAt, repeat }) {
  const names = (days) => days.map((d) => EARLY[d]).join(' and ');
  const passed = (days) => new Date(dueAt).setDate(new Date(dueAt).getDate() - days) <= Date.now();
  const firstOnly = picked.filter((d) => d >= SHORTEST_GAP[repeat]);
  const late = (repeat === 'none' ? picked : firstOnly).filter(passed);
  const once = firstOnly.filter((d) => !passed(d));
  return [
    late.length ? `${names(late)} early has already passed for this date.` : '',
    once.length ? `${names(once)} early: before the first date only.` : '',
  ].filter(Boolean).join(' ');
}

function earlyPicker(r, id, onchange) {
  const boxes = Object.entries(EARLY).map(([days, label]) => el('label', {},
    el('input', { type: 'checkbox', checked: r.early.includes(Number(days)),
      'data-days': days, 'data-key': `early${days}-${id}`, onchange }), label));
  const hint = earlyHint(r.early, r);
  return el('div', { className: 'early', role: 'group', 'aria-label': 'Also alert me early' },
    el('span', { textContent: 'Alert early:' }), ...boxes,
    el('p', { className: 'early-hint', textContent: hint, hidden: !hint }));
}
const pickedDays = (root) =>
  [...root.querySelectorAll('[data-days]:checked')].map((box) => Number(box.dataset.days));

function reminderCard(r) {
  const early = r.ringing && r.dueAt > Date.now();
  const repeat = r.repeat === 'none' ? '' : `, ${r.repeat}`;
  let status = `${when(r.dueAt)}${repeat}`;
  if (r.done) status = `Done, was ${status}`;
  else if (early) status = `Coming up ${status}`;
  else if (r.ringing) status = `Due ${status}`;
  else if (r.snoozedUntil) status = `Snoozed until ${when(r.snoozedUntil)}${repeat}`;

  const actions = [];
  if (early) {
    actions.push(button('Got it', `ok-${r.id}`, () => send({ type: 'reminder/dismiss', id: r.id })));
    actions[0].title = 'Stop this alert and keep the later ones';
  } else if (r.ringing) {
    for (const [minutes, label] of [[10, 'Snooze 10 min'], [60, 'Snooze 1 hour']]) {
      actions.push(button(label, `snooze${minutes}-${r.id}`, () => send({ type: 'reminder/snooze', id: r.id, minutes })));
    }
  }
  if (!r.done) actions.push(button('Done', `done-${r.id}`, () => send({ type: 'reminder/complete', id: r.id })));
  actions.push(button('Delete', `del-${r.id}`, () => remove('reminders', r, 'Reminder deleted')));

  return el('article', { className: `card reminder${r.ringing ? ' ringing' : ''}${r.done ? ' done' : ''}` },
    el('strong', { textContent: r.title }),
    el('span', { className: 'when', textContent: status }),
    ...(r.done ? [] : [earlyPicker(r, r.id, (e) =>
      send({ type: 'reminder/early', id: r.id, early: pickedDays(e.target.closest('.early')) }))]),
    el('div', { className: 'bar' }, ...actions));
}

const VIEWS = {
  notes: { card: noteCard, text: (n) => n.text, empty: 'No notes yet. Write one above.' },
  checklists: { card: checklistCard, text: (c) => [c.title, ...c.items.map((i) => i.text)].join('\n'),
    empty: 'No checklists yet. Name one above, for example Groceries.' },
  reminders: { card: reminderCard, text: (r) => r.title, empty: 'No reminders yet.' },
};

const time = (r) => r.snoozedUntil ?? r.dueAt;
const byUrgency = (a, b) => a.done - b.done || b.ringing - a.ringing || time(a) - time(b);

// --- render ---
function render() {
  needsRedraw = false;
  const focused = document.activeElement;
  const key = focused?.dataset?.key;
  const typing = key && 'selectionStart' in focused && focused.type !== 'checkbox';
  const kept = typing && { value: focused.value, start: focused.selectionStart, end: focused.selectionEnd };
  const scroll = $('main').scrollTop;

  document.body.classList.toggle('searching', query !== '');
  let found = 0;
  for (const name of LISTS) {
    const { card, text, empty } = VIEWS[name];
    let entries = state[name];
    if (name === 'reminders') entries = [...entries].sort(byUrgency);
    if (query) entries = entries.filter((x) => matches(text(x)));
    found += entries.length;
    const section = document.getElementById(name);
    section.hidden = query ? entries.length === 0 : name !== tab;
    section.querySelector('.list').replaceChildren(
      ...(entries.length ? entries.map(card) : [el('p', { className: 'empty', textContent: empty })]));
    const tabButton = $(`#tab-${name}`);
    tabButton.setAttribute('aria-selected', String(name === tab));
    tabButton.tabIndex = name === tab ? 0 : -1;
  }
  $('#no-results').hidden = !query || found > 0;

  const ringing = state.reminders.filter((r) => r.ringing).length;
  $('#ring-count').hidden = ringing === 0;
  $('#ring-count').textContent = ringing;

  const { pinned, theme } = state.settings;
  $('#pin').setAttribute('aria-pressed', String(pinned));
  $('#pin').title = pinned ? 'Kept above other windows' : 'Not kept above other windows';
  document.documentElement.dataset.theme = theme;
  for (const b of $('#themes').children) b.setAttribute('aria-pressed', String(b.dataset.theme === theme));
  $('#autostart').checked = state.autostart;

  $('main').scrollTop = scroll;
  if (key) {
    const again = document.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (again) {
      if (kept) {
        again.value = kept.value;
        again.setSelectionRange(kept.start, kept.end);
      }
      again.focus({ preventScroll: true });
    }
  }
}

$('#themes').append(...Object.entries(THEMES).map(([theme, label]) =>
  el('button', { type: 'button', 'data-theme': theme, 'aria-pressed': 'false',
    onclick: () => send({ type: 'settings/theme', theme }) },
  el('span', { className: 'sample', 'data-sample': theme }), label)));

// --- button icon ---
const SIZE = 256;
function circle(draw) {
  const canvas = el('canvas', { width: SIZE, height: SIZE });
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
  ctx.clip();
  draw(ctx);
  return canvas.toDataURL('image/png');
}

// The tray needs a picture, so ready-made icons are drawn as one too.
const drawIcon = (name) => circle((ctx) => {
  ctx.fillStyle = '#ffc93c';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.translate(SIZE * 0.22, SIZE * 0.22);
  ctx.scale((SIZE * 0.56) / 24, (SIZE * 0.56) / 24);
  Object.assign(ctx, { strokeStyle: '#23304a', lineWidth: 2.4, lineCap: 'round', lineJoin: 'round' });
  ctx.stroke(new Path2D(ICONS[name].path));
});

// Takes the largest centred square, then cuts it to a circle.
async function cropPicture(file) {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  return circle((ctx) => {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  });
}

function iconError(message) {
  $('#icon-error').textContent = message;
  $('#icon-error').hidden = !message;
}

async function chooseIcon(name, png) {
  iconError(await api.setIcon(name, png) ? '' : 'The icon could not be saved. Please try again.');
}

function drawIconChoices({ name: current, picture }) {
  const focused = document.activeElement?.dataset.icon;
  const choice = (name, label, art, onclick) => el('button', {
    type: 'button', 'data-icon': name, 'aria-pressed': String(name === current), onclick,
  }, el('span', { className: 'sample drawn' }, art), label);
  $('#icons').replaceChildren(
    ...Object.entries(ICONS).map(([name, { label, path }]) =>
      choice(name, label, drawing(path), () => chooseIcon(name, drawIcon(name)))),
    ...(picture ? [choice('custom', 'My picture', el('img', { src: picture, alt: '' }), () => chooseIcon('custom'))] : []));
  if (focused) $(`#icons [data-icon=${focused}]`)?.focus();
}

$('#upload').addEventListener('click', () => $('#picture').click());
$('#picture').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  if (!file) return;
  let png;
  try {
    png = await cropPicture(file);
  } catch {
    iconError('That file could not be opened as a picture. Try a JPG or PNG.');
    return;
  } finally {
    e.target.value = ''; // so the same file can be chosen again
  }
  await chooseIcon('custom', png);
});

function showSettings(open) {
  $('#settings').hidden = !open;
  $('#settings-button').setAttribute('aria-expanded', String(open));
}

function selectTab(name) {
  tab = name;
  render();
}

// --- events ---
for (const b of document.querySelectorAll('nav button')) {
  b.addEventListener('click', () => selectTab(b.dataset.tab));
  b.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    selectTab(LISTS[(LISTS.indexOf(tab) + step + LISTS.length) % LISTS.length]);
    $(`#tab-${tab}`).focus();
  });
}

$('#search').addEventListener('input', (e) => {
  query = e.target.value.trim().toLocaleLowerCase();
  render();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#settings').hidden) {
    showSettings(false);
    $('#settings-button').focus();
  } else if (e.key === 'Escape' && !query) api.hidePanel();
  else if (e.key === 'Escape') {
    query = '';
    $('#search').value = '';
    render();
  }
});

$('#add-note').addEventListener('submit', (e) => {
  e.preventDefault();
  const box = e.target.elements.text;
  const text = box.value;
  $('#note-error').hidden = text.trim() !== '';
  box.focus();
  if (!text.trim()) return;
  box.value = '';
  send({ type: 'note/add', text });
});
$('#add-note textarea').addEventListener('input', () => { $('#note-error').hidden = true; });
$('#add-note textarea').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.ctrlKey) e.target.form.requestSubmit();
});

$('#add-checklist').addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = e.target.elements.title.value;
  if (!title.trim()) return;
  e.target.reset();
  await send({ type: 'checklist/add', title });
  $('#checklists .list form input')?.focus();
});

function refreshNewEarly() {
  const { due, repeat } = $('#add-reminder').elements;
  const hint = earlyHint(pickedDays($('#new-early')), { dueAt: new Date(due.value).getTime(), repeat: repeat.value });
  $('#new-early .early-hint').textContent = hint;
  $('#new-early .early-hint').hidden = !hint;
}
$('#new-early').append(earlyPicker({ dueAt: Date.now(), repeat: 'none', early: [] }, 'new', refreshNewEarly));
$('#add-reminder').addEventListener('input', refreshNewEarly);

function resetReminderForm() {
  const form = $('#add-reminder');
  form.reset();
  const soon = new Date(Date.now() + 3_600_000);
  form.elements.due.value = localInput(soon);
  refreshNewEarly();
}

$('#add-reminder').addEventListener('submit', (e) => {
  e.preventDefault();
  const { title, due, repeat } = e.target.elements;
  const dueAt = new Date(due.value).getTime();
  let error = '';
  if (!title.value.trim()) error = 'Enter what to be reminded about.';
  else if (Number.isNaN(dueAt)) error = 'Choose a date and time.';
  else if (dueAt <= Date.now()) error = 'Choose a time in the future.';
  $('#reminder-error').textContent = error;
  $('#reminder-error').hidden = !error;
  if (error) return;
  send({ type: 'reminder/add', title: title.value, dueAt, repeat: repeat.value, early: pickedDays($('#new-early')) });
  resetReminderForm();
});

$('#pin').addEventListener('click', () => send({ type: 'settings/pin', pinned: !state.settings.pinned }));
$('#settings-button').addEventListener('click', () => showSettings($('#settings').hidden));
$('#hide').addEventListener('click', () => api.hidePanel());
$('#autostart').addEventListener('change', async (e) => {
  state = await api.setAutostart(e.target.checked);
  render();
});
$('#undo button').addEventListener('click', () => {
  if (undo) send(undo);
  hideUndo();
});

api.onState((next) => {
  state = next;
  render();
});
api.onIcon(drawIconChoices);
api.onShowReminders(() => {
  query = '';
  $('#search').value = '';
  showSettings(false);
  selectTab('reminders');
});

resetReminderForm();
api.getState().then((next) => {
  state = next;
  render();
});

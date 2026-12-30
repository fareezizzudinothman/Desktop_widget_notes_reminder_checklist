'use strict';
// Pure state changes: reduce(state, action, ctx) -> new state.
// Every value coming from the UI is validated here.
const { randomUUID } = require('node:crypto');
const { REPEATS, cleanEarly, complete, snooze, dismiss, setEarly } = require('./reminders');
const { THEMES } = require('./themes');
const { ICONS } = require('../renderer/icons');

const COLORS = ['yellow', 'pink', 'blue', 'green', 'purple'];
const LIMITS = { note: 20_000, title: 200 };
const LISTS = ['notes', 'checklists', 'reminders'];

// A ready-made icon, or the user's own picture.
const isIcon = (name) => name === 'custom' || Object.hasOwn(ICONS, name);

const defaultState = () => ({
  version: 1,
  notes: [],
  checklists: [],
  reminders: [],
  settings: { pinned: true, theme: 'system', icon: 'note', bubble: null, panel: { width: 360, height: 540 } },
});

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const time = (v) => (Number.isFinite(v) && Math.abs(v) < 8.64e15 ? v : null);
const id = (v) => (typeof v === 'string' && v ? v : randomUUID());
const objects = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

// A random colour, but never the same as the newest note's, so neighbours differ.
function randomColor(notes) {
  const choices = COLORS.filter((c) => c !== notes[0]?.color);
  return choices[Math.floor(Math.random() * choices.length)];
}

const cleanNote = (n) => ({
  id: id(n.id),
  text: str(n.text, LIMITS.note),
  color: COLORS.includes(n.color) ? n.color : 'yellow',
});

const cleanItem = (i) => ({ id: id(i.id), text: str(i.text, LIMITS.title), done: i.done === true });

const cleanChecklist = (c) => ({
  id: id(c.id),
  title: str(c.title, LIMITS.title),
  items: objects(c.items).map(cleanItem),
});

function cleanReminder(r) {
  const dueAt = time(r.dueAt);
  if (dueAt === null) return null;
  const day = r.anchorDay;
  return {
    id: id(r.id),
    title: str(r.title, LIMITS.title),
    dueAt,
    repeat: REPEATS.includes(r.repeat) ? r.repeat : 'none',
    early: cleanEarly(r.early),
    anchorDay: Number.isInteger(day) && day >= 1 && day <= 31 ? day : new Date(dueAt).getDate(),
    snoozedUntil: time(r.snoozedUntil),
    // Reminders saved before early alerts existed only ever alerted when due.
    alertedAt: time(r.alertedAt) ?? (r.ringing === true || time(r.snoozedUntil) !== null ? dueAt : null),
    ringing: r.ringing === true,
    done: r.done === true,
  };
}

const CLEAN = { notes: cleanNote, checklists: cleanChecklist, reminders: cleanReminder };

// Turns whatever was on disk into a valid state.
function normalize(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;
  for (const list of LISTS) base[list] = objects(raw[list]).map(CLEAN[list]).filter(Boolean);
  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  if (typeof s.pinned === 'boolean') base.settings.pinned = s.pinned;
  if (isIcon(s.icon)) base.settings.icon = s.icon;
  if (Object.hasOwn(THEMES, s.theme)) base.settings.theme = s.theme;
  if (Number.isFinite(s.bubble?.x) && Number.isFinite(s.bubble?.y)) {
    base.settings.bubble = { x: Math.round(s.bubble.x), y: Math.round(s.bubble.y) };
  }
  if (s.panel?.width > 0 && s.panel?.height > 0) {
    base.settings.panel = { width: Math.round(s.panel.width), height: Math.round(s.panel.height) };
  }
  return base;
}

const edit = (state, list, targetId, fn) => ({
  ...state,
  [list]: state[list].map((x) => (x.id === targetId ? fn(x) : x)),
});
const setting = (state, patch) => ({ ...state, settings: { ...state.settings, ...patch } });

const HANDLERS = {
  'note/add': (s, a) => {
    const text = str(a.text, LIMITS.note).trim();
    if (!text) return s;
    const color = COLORS.includes(a.color) ? a.color : randomColor(s.notes);
    return { ...s, notes: [cleanNote({ text, color }), ...s.notes] };
  },
  'note/text': (s, a) => edit(s, 'notes', a.id, (n) => ({ ...n, text: str(a.text, LIMITS.note) })),
  'note/color': (s, a) =>
    COLORS.includes(a.color) ? edit(s, 'notes', a.id, (n) => ({ ...n, color: a.color })) : s,

  'checklist/add': (s, a) => {
    const title = str(a.title, LIMITS.title).trim();
    return title ? { ...s, checklists: [cleanChecklist({ title }), ...s.checklists] } : s;
  },
  'checklist/title': (s, a) =>
    edit(s, 'checklists', a.id, (c) => ({ ...c, title: str(a.title, LIMITS.title) })),
  'checklist/clear-done': (s, a) =>
    edit(s, 'checklists', a.id, (c) => ({ ...c, items: c.items.filter((i) => !i.done) })),
  'item/add': (s, a) => {
    const text = str(a.text, LIMITS.title).trim();
    return text
      ? edit(s, 'checklists', a.id, (c) => ({ ...c, items: [...c.items, cleanItem({ text })] }))
      : s;
  },
  'item/toggle': (s, a) =>
    edit(s, 'checklists', a.id, (c) => ({
      ...c,
      items: c.items.map((i) => (i.id === a.itemId ? { ...i, done: !i.done } : i)),
    })),
  'item/delete': (s, a) =>
    edit(s, 'checklists', a.id, (c) => ({ ...c, items: c.items.filter((i) => i.id !== a.itemId) })),

  'reminder/add': (s, a, now) => {
    const title = str(a.title, LIMITS.title).trim();
    const reminder = title && cleanReminder({ title, dueAt: a.dueAt, repeat: a.repeat, early: a.early,
      alertedAt: Math.min(now, a.dueAt - 1) }); // skips early alerts already in the past
    return reminder ? { ...s, reminders: [...s.reminders, reminder] } : s;
  },
  'reminder/complete': (s, a, now) => edit(s, 'reminders', a.id, (r) => complete(r, now)),
  'reminder/dismiss': (s, a, now) => edit(s, 'reminders', a.id, (r) => dismiss(r, now)),
  'reminder/early': (s, a, now) => edit(s, 'reminders', a.id, (r) => setEarly(r, a.early, now)),
  'reminder/snooze': (s, a, now) =>
    a.minutes > 0 && a.minutes <= 1440
      ? edit(s, 'reminders', a.id, (r) => (r.done ? r : snooze(r, a.minutes, now)))
      : s,

  // Undo support: `delete` drops an entry, `restore` puts the deleted copy back in place.
  delete: (s, a) =>
    LISTS.includes(a.list) ? { ...s, [a.list]: s[a.list].filter((x) => x.id !== a.id) } : s,
  restore: (s, a) => {
    if (!LISTS.includes(a.list) || !a.entry || typeof a.entry !== 'object') return s;
    const entry = CLEAN[a.list](a.entry);
    if (!entry || s[a.list].some((x) => x.id === entry.id)) return s;
    const copy = [...s[a.list]];
    copy.splice(Number.isInteger(a.index) && a.index >= 0 ? a.index : 0, 0, entry);
    return { ...s, [a.list]: copy };
  },

  'settings/pin': (s, a) => setting(s, { pinned: a.pinned === true }),
  'settings/theme': (s, a) => (Object.hasOwn(THEMES, a.theme) ? setting(s, { theme: a.theme }) : s),
};

function reduce(state, action, now = Date.now()) {
  const type = action && action.type;
  return Object.hasOwn(HANDLERS, type) ? HANDLERS[type](state, action, now) : state;
}

module.exports = { COLORS, isIcon, defaultState, normalize, reduce };

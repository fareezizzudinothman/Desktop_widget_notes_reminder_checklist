'use strict';
// Pure reminder logic. No Electron, no I/O. Times are epoch milliseconds.

const REPEATS = ['none', 'daily', 'weekly', 'monthly'];
const EARLY = [30, 7, 1]; // days before the due time that can also alert
const SHORTEST_GAP = { none: Infinity, daily: 1, weekly: 7, monthly: 28 };

const cleanEarly = (days) => EARLY.filter((d) => Array.isArray(days) && days.includes(d));

// Early alerts as long as the repeat itself only make sense before the first date.
// Later occurrences keep the shorter ones.
const laterEarly = (r) => r.early.filter((d) => d < SHORTEST_GAP[r.repeat]);

// The nth occurrence after `dueAt`, in local time (so 9:00 stays 9:00 across DST).
// `anchorDay` keeps monthly reminders on e.g. the 31st after a shorter month.
function occurrence(dueAt, repeat, n, anchorDay) {
  const d = new Date(dueAt);
  if (repeat === 'daily') d.setDate(d.getDate() + n);
  else if (repeat === 'weekly') d.setDate(d.getDate() + 7 * n);
  else if (repeat === 'monthly') {
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(anchorDay, lastDay));
  }
  return d.getTime();
}

// First occurrence strictly after `after`.
function nextOccurrence(reminder, after) {
  let n = 1;
  let next;
  do next = occurrence(reminder.dueAt, reminder.repeat, n++, reminder.anchorDay);
  while (next <= after);
  return next;
}

// Every moment this occurrence alerts: the chosen days before, and the due time itself.
function alertTimes(reminder) {
  return [...reminder.early, 0].map((days) => {
    const d = new Date(reminder.dueAt);
    d.setDate(d.getDate() - days);
    return d.getTime();
  });
}

// Returns the same object when there is nothing to alert.
function check(r, now) {
  const snoozed = r.snoozedUntil !== null && r.snoozedUntil > now;
  if (r.done) return r;
  let { dueAt, early } = r;
  // Still unanswered when the next occurrence starts alerting: move on to that one.
  while (r.repeat !== 'none' && !snoozed) {
    const following = nextOccurrence({ ...r, dueAt }, dueAt);
    if (Math.min(...alertTimes({ dueAt: following, early: laterEarly(r) })) > now) break;
    dueAt = following;
    early = laterEarly(r);
  }
  // Several alerts missed while the app was closed become one.
  const reached = alertTimes({ dueAt, early }).some((t) => t <= now && t > (r.alertedAt ?? -Infinity));
  const snoozeOver = r.snoozedUntil !== null && !snoozed;
  return reached || snoozeOver
    ? { ...r, dueAt, early, ringing: true, snoozedUntil: null, alertedAt: now }
    : r;
}

// Marks everything that should alert as ringing. Returns the new list and what just started ringing.
function tick(reminders, now) {
  const next = reminders.map((r) => check(r, now));
  return { reminders: next, fired: next.filter((r, i) => r !== reminders[i]) };
}

// One-time reminders finish; repeating ones move to their next occurrence.
function complete(reminder, now) {
  if (reminder.repeat === 'none') {
    return { ...reminder, done: true, ringing: false, snoozedUntil: null };
  }
  return {
    ...reminder,
    dueAt: nextOccurrence(reminder, Math.max(now, reminder.dueAt)),
    early: laterEarly(reminder),
    ringing: false,
    snoozedUntil: null,
    alertedAt: now,
  };
}

function snooze(reminder, minutes, now) {
  return { ...reminder, ringing: false, snoozedUntil: now + minutes * 60_000, alertedAt: now };
}

// Answers an early alert. The remaining alerts still come.
function dismiss(reminder, now) {
  return reminder.ringing && reminder.dueAt > now ? { ...reminder, ringing: false, alertedAt: now } : reminder;
}

function setEarly(reminder, days, now) {
  return {
    ...reminder,
    early: cleanEarly(days),
    // A choice whose time has already passed must not alert straight away.
    alertedAt: reminder.dueAt > now ? now : reminder.alertedAt,
  };
}

module.exports = { REPEATS, cleanEarly, occurrence, nextOccurrence, tick, complete, snooze, dismiss, setEarly };

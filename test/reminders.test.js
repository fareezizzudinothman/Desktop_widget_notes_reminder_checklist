'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { nextOccurrence, tick, complete, snooze, dismiss, setEarly } = require('../src/core/reminders');

const at = (...a) => new Date(...a).getTime();
const make = (o = {}) => ({
  id: 'r', title: 'Pay bill', dueAt: at(2026, 0, 31, 9), repeat: 'none', anchorDay: 31,
  snoozedUntil: null, ringing: false, done: false, early: [], alertedAt: null, ...o,
});

test('fires once, exactly when due', () => {
  const r = make();
  assert.equal(tick([r], r.dueAt - 1).fired.length, 0);
  const first = tick([r], r.dueAt);
  assert.equal(first.fired.length, 1);
  assert.equal(tick(first.reminders, r.dueAt + 60_000).fired.length, 0);
});

test('a reminder missed while the app was closed fires on the next tick', () => {
  assert.equal(tick([make()], at(2026, 2, 1)).fired.length, 1);
});

test('completed reminders never fire', () => {
  assert.equal(tick([make({ done: true })], at(2027, 0, 1)).fired.length, 0);
});

test('snooze silences, then fires again', () => {
  const now = at(2026, 0, 31, 9, 1);
  const s = snooze(make({ ringing: true }), 10, now);
  assert.equal(tick([s], now + 9 * 60_000).fired.length, 0);
  assert.equal(tick([s], now + 10 * 60_000).fired.length, 1);
});

test('completing a one-time reminder finishes it', () => {
  assert.equal(complete(make({ ringing: true }), Date.now()).done, true);
});

test('completing a repeating reminder skips missed occurrences and keeps the time', () => {
  const r = complete(make({ repeat: 'daily', ringing: true }), at(2026, 1, 5, 12));
  assert.equal(r.dueAt, at(2026, 1, 6, 9));
  assert.equal(r.done, false);
  assert.equal(r.ringing, false);
});

test('completing early moves to the following occurrence', () => {
  const r = complete(make({ repeat: 'weekly' }), at(2026, 0, 30));
  assert.equal(r.dueAt, at(2026, 1, 7, 9));
});

test('monthly on the 31st uses short month ends and returns to the 31st', () => {
  const feb = nextOccurrence(make({ repeat: 'monthly' }), 0);
  assert.equal(feb, at(2026, 1, 28, 9));
  assert.equal(nextOccurrence(make({ repeat: 'monthly', dueAt: feb }), feb), at(2026, 2, 31, 9));
});

test('an ignored repeating reminder alerts again at its next occurrence', () => {
  const r = make({ repeat: 'daily', ringing: true, alertedAt: make().dueAt });
  assert.equal(tick([r], at(2026, 1, 1, 8)).fired.length, 0);
  const again = tick([r], at(2026, 1, 3, 10));
  assert.equal(again.fired.length, 1);
  assert.equal(again.reminders[0].dueAt, at(2026, 1, 3, 9));
});

// Runs through the given moments and returns the ones that alerted.
const alerts = (reminder, times) => {
  let list = [reminder];
  return times.filter((now) => {
    const result = tick(list, now);
    list = result.reminders;
    return result.fired.length > 0;
  });
};

test('early alerts fire 30 days, 1 week and 1 day before, then when due, even if ignored', () => {
  const due = at(2026, 5, 30, 9);
  const expected = [at(2026, 4, 31, 9), at(2026, 5, 23, 9), at(2026, 5, 29, 9), due];
  const times = expected.flatMap((t) => [t - 1, t, t + 5000]);
  assert.deepEqual(alerts(make({ dueAt: due, early: [30, 7, 1] }), times), expected);
  assert.deepEqual(alerts(make({ dueAt: due, early: [7] }), times), [expected[1], due]);
});

test('early alerts missed while closed become one', () => {
  const r = make({ dueAt: at(2026, 5, 30, 9), early: [30, 7, 1] });
  assert.equal(alerts(r, [at(2026, 5, 29, 12), at(2026, 5, 29, 13)]).length, 1);
});

test('answering or snoozing an early alert keeps the due alert', () => {
  const due = at(2026, 5, 30, 9);
  const now = at(2026, 5, 29, 9);
  const [ringing] = tick([make({ dueAt: due, early: [1] })], now).reminders;
  assert.equal(dismiss(ringing, now).ringing, false);
  assert.deepEqual(alerts(dismiss(ringing, now), [now + 1, due - 1, due]), [due]);
  assert.deepEqual(alerts(snooze(ringing, 10, now), [now + 600_000, due - 1, due]), [now + 600_000, due]);
  assert.equal(dismiss({ ...ringing, dueAt: now }, now).ringing, true); // due now: needs snooze or done
});

test('repeating reminders alert early for every occurrence, answered or not', () => {
  const r = make({ repeat: 'monthly', dueAt: at(2026, 0, 15, 9), anchorDay: 15, early: [7] });
  const times = [at(2026, 0, 8, 9), at(2026, 0, 15, 9), at(2026, 1, 8, 8), at(2026, 1, 8, 9), at(2026, 1, 15, 9)];
  assert.deepEqual(alerts(r, times), times.filter((x) => x !== times[2]));
  const next = complete({ ...r, ringing: true }, at(2026, 0, 15, 10));
  assert.deepEqual(alerts(next, times.slice(2)), times.slice(3));
});

test('choosing an early alert whose time has passed does not alert at once', () => {
  const now = at(2026, 0, 30, 9);
  const r = setEarly(make(), [7, 1, 99], now);
  assert.deepEqual(r.early, [7, 1]);
  assert.deepEqual(alerts(r, [now + 1, r.dueAt]), [r.dueAt]);
});

test('an early alert longer than the repeat comes before the first date only', () => {
  const day = (n) => at(2026, 5, n, 9);
  const daily = make({ repeat: 'daily', dueAt: day(30), early: [30, 7, 1] });
  assert.deepEqual(alerts(daily, [at(2026, 4, 31, 9), day(23), day(24), day(29), day(30), day(30) + 1, day(31), day(32)]),
    [at(2026, 4, 31, 9), day(23), day(29), day(30), day(31), day(32)]);
  assert.deepEqual(complete(daily, day(30)).early, []);
  const weekly = make({ repeat: 'weekly', dueAt: day(10), early: [7, 1] });
  assert.deepEqual(alerts(weekly, [day(3), day(9), day(10), day(11), day(16), day(17)]),
    [day(3), day(9), day(10), day(16), day(17)]);
  assert.deepEqual(complete(weekly, day(10)).early, [1]);
});

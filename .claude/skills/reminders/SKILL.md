---
name: reminders
description: Change or fix task reminders in Sticky Widget - due times, early alerts, repeating, snoozing, completing, or Windows notifications.
---

# Reminders

- Data: `{ id, title, dueAt, repeat, early, anchorDay, snoozedUntil, alertedAt, ringing, done }`. Times are epoch milliseconds.
- Logic: `src/core/reminders.js` (pure). Timer and notifications: `checkReminders` and `alertReminder` in `src/app.js`. Interface: `reminderCard` in `panel.js`.
- The app checks every 5 seconds, at start and after sleep. Reminders missed while it was closed ring at the next start.
- A ringing reminder stays ringing until it is snoozed or done. An ignored repeating one alerts again when its next occurrence starts alerting.
- Early alerts: `early` holds days before the due time (30, 7, 1). The list is in `EARLY` in both `reminders.js` and `panel.js`; keep them the same.
- `alertedAt` is when it last alerted or was answered; only alert times after it fire. Several missed alerts become one.
- An early alert as long as the repeat (such as 1 day on a daily one) comes before the first date only; `laterEarly` drops it afterwards.
- Never grey out the choices: the user found that confusing. `earlyHint` in `panel.js` says in words when a ticked one has already passed or applies to the first date only.
- An early alert offers Got it (`reminder/dismiss`, later alerts still come) or Done (finishes this occurrence).
- Done on a repeating reminder moves it to the next future occurrence, skipping missed ones.
- Repeats use local calendar dates, not added hours. `anchorDay` lets the 31st return after a short month.
- Snooze buttons are in the panel. Clicking the notification opens them.
- Dates show the year only when it is not this year: `when` in `panel.js`, `alertText` in `app.js`.
- Windows only shows notifications for apps with a Start menu shortcut whose ID matches `APP_ID`; `ensureShortcut` writes it at each start.
- The badge on the button is the dependable alert. If a notification fails, the panel opens too.

Tests: `test/reminders.test.js`, `test/app.test.js`, `test/panel.test.js`. Pass a fixed time; do not wait for real time.

---
name: system-tray
description: Change or fix the Sticky Widget system tray icon, its menu, or what closing and quitting do.
---

# System tray

- `refreshTray` in `src/app.js` builds the menu. Call it again when a value shown in the menu changes.
- Clicking the icon shows or hides the panel. The menu also brings back a lost button, sets Start with Windows, and quits.
- Closing the panel hides it so reminders keep working. Only Quit ends the app (`quitting` in `before-quit`), and it saves first.
- The icon is drawn by `scripts/make-icons.js`. Run `npm run icons` after changing it.

Tests: `test/app.test.js`.

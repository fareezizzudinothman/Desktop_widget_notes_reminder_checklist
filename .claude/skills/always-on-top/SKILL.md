---
name: always-on-top
description: Change or fix the pin in Sticky Widget that keeps the panel above other windows.
---

# Always-on-top pin

- Stored as `settings.pinned`, on by default. Action: `settings/pin`. Button: `#pin` in `panel.html`.
- `applySettings` in `src/app.js` applies it with `panel.setAlwaysOnTop`.
- The pin controls the panel only. The floating button is always on top, otherwise it could not be reached.

Tests: the pin tests in `test/app.test.js` and `test/panel.test.js`.

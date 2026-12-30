---
name: floating-button
description: Change or fix the round floating button of Sticky Widget - its look, dragging, click to show or hide, position, or where the panel opens.
---

# Floating button

- Page: `src/renderer/bubble.*`. Movement: `onDrag`, `moveBubble`, `togglePanel` in `src/app.js`. Geometry: `src/core/placement.js`.
- The page only reports `start`, `move`, `end` or `cancel`. The main process reads the real cursor position and moves the window.
- Do not use `-webkit-app-region: drag`: it swallows clicks.
- Moving less than `CLICK_SLOP` pixels counts as a click.
- Always use `setBounds` with the full size. `setPosition` can grow the window on scaled displays.
- The window is `focusable: false`, so clicking it does not interrupt typing elsewhere.
- The position is saved when a drag ends, and pulled back on screen at start and when displays change.
- If you change the button size, update `BUBBLE` in `placement.js` and `bubble.css` together.

Tests: `node --test test/placement.test.js test/app.test.js`, plus the button test in `test/panel.test.js`.

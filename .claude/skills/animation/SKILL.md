---
name: animation
description: Change or fix the open and close animation of the Sticky Widget panel - its shape, speed, smoothness, flicker, or turning it off.
---

# Open and close animation

- Like minimising on a Mac: the panel is pulled into the round button, and flows back out.
- A normal window cannot bend, so a third, see-through window (`src/renderer/effect.*`) plays it with a picture of the panel. Clicks pass through it.
- Shape and speed: `genieSlices` and `GENIE_MS` in `src/renderer/genie.js` (pure). Positions: `effectArea` in `placement.js`.
- Order: `animate` in `src/app.js` captures the panel and sends `play`; the page answers `ready` (first frame drawn) and `done`.
- Opening: the real panel is shown at opacity 0, so typing works at once, and turns visible on `done`. Closing: it is hidden on `ready`.
- Use `isOpen`, not `panel.isVisible()`, to know whether the panel is open. Always go through `showPanel` and `hidePanel`.
- Clicking again or dragging midway calls `playing.finish()`, which jumps to the end. So does a failed capture, or no answer within `EFFECT_LIMIT_MS`. The panel must never stay invisible.
- Skipped when Windows' "Animation effects" setting is off.

Tests: `test/genie.test.js`, and the animation tests in `test/app.test.js`. How smooth it looks needs the user.

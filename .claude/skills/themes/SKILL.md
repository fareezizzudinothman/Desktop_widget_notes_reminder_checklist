---
name: themes
description: Change, fix or add colour themes in Sticky Widget, including light and dark mode, the theme picker, and styling.
---

# Themes

- Themes: `system` (Auto, default), `light`, `dark`, `ocean`, `forest`, `rose`, `midnight`, `sunset`. Stored as `settings.theme`; action `settings/theme`.
- The picker is in Settings (`#settings`), above the button icons.
- To add one: its name and `light` or `dark` in `src/core/themes.js`, its colours in `src/renderer/themes.css`, and its label in `THEMES` in `src/renderer/panel.js`.
- `themes.css` is shared by the panel and the round button. Do not put theme colours in `panel.css` or `bubble.css`; use the variables.
- `applySettings` in `src/app.js` sets `nativeTheme.themeSource` (light or dark controls and note colours) and tells the round button its theme.
- Put text on the accent colour with `--on-accent`, never a fixed colour.

Tests: `test/themes.test.js` fails if any theme's text is below 4.5:1 contrast. The picker is in `test/panel.test.js`. How it looks needs the hidden check or the user.

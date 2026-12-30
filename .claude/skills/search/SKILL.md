---
name: search
description: Change or fix searching across notes, checklists and reminders in Sticky Widget.
---

# Search

- Lives in `render` in `src/renderer/panel.js`. It is not stored.
- While there is a query, all sections with matches show together, and tabs and add forms are hidden by the `searching` class.
- Each type says what is searchable through `text` in `VIEWS`. Update it when adding a text field.
- Matching ignores case. Escape clears the search first, then hides the panel.

Tests: the search test in `test/panel.test.js`.

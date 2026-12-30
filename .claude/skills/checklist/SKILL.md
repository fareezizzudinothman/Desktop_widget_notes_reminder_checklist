---
name: checklist
description: Change or fix checklists in Sticky Widget - lists, items, ticking, progress, or clearing finished items.
---

# Checklist

- Data: `{ id, title, items: [{ id, text, done }] }`. There can be many lists.
- Actions: `checklist/add`, `checklist/title`, `checklist/clear-done`, `item/add`, `item/toggle`, `item/delete`, and the shared `delete` and `restore`.
- Interface: `checklistCard` in `src/renderer/panel.js`.
- The user asked for **Delete list** as a button at the top right of the card, and **Add** as a solid button.
- Blank names and items are ignored by the reducer.
- After adding an item, focus stays in the box so several can be typed in a row. Keep its `data-key`.
- Deleting a whole list can be undone. Removing one item cannot.

Tests: `test/actions.test.js`, `test/panel.test.js`.

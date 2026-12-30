---
name: notes
description: Change or fix sticky notes in Sticky Widget - writing, colours, deleting, undo, or adding new note fields.
---

# Notes

- Data: `{ id, text, color }`, newest first. Actions: `note/add`, `note/text`, `note/color`, and the shared `delete` and `restore`.
- Interface: `noteCard` in `src/renderer/panel.js`.
- Empty notes cannot be created: the form shows a message and the reducer ignores blank text. Clearing an existing note is allowed.
- New notes get a random colour, never the same as the newest note (`randomColor` in `actions.js`).
- Typing sends `note/text` with `redraw: false`, so the text box is not replaced on each key. The local copy is updated first.
- To add a colour: `COLORS` in both `actions.js` and `panel.js`, then a `light-dark()` variable and the `.note` and `.swatch` rules in `panel.css`.
- **Copy** is an icon (`copyButton` in `panel.js`) that becomes a tick for 1.5 seconds. It sends the note's current text to the main process (`copy` in `app.js`), which writes the clipboard. Blank notes are ignored.
- Deleting is immediate with an Undo bar (`remove` in `panel.js`), so no confirmation box is needed.

Tests: `test/actions.test.js`, `test/panel.test.js`.

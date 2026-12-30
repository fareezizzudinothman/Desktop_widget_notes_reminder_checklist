---
name: button-icon
description: Change, fix or add icons for the Sticky Widget round button and tray, including uploading a picture that is cropped to a circle.
---

# Button icon

- Chosen in Settings in the panel. Stored as `settings.icon`: a name from `src/renderer/icons.js`, or `custom` for the user's picture.
- To add a ready-made icon, add a label and a 24x24 line path to `icons.js`. Nothing else is needed.
- The panel draws every choice as a 256px round PNG (`circle` in `panel.js`). `cropPicture` uses the largest centred square.
- `setIcon` in `src/app.js` checks the name and picture, then saves `data/icons/<name>.png`. The name check also stops paths leaving that folder.
- `applyIcon` updates the tray and both pages. Notifications use the same file.
- Ready-made icons on the round button follow the theme. In the tray they are always yellow.
- The Start menu shortcut keeps the original icon.

Tests: icon tests in `test/app.test.js` and `test/panel.test.js`. Real drawing is only covered by the hidden check.

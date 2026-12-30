---
name: saving-data
description: Change or fix how Sticky Widget saves, loads, backs up or migrates its data.
---

# Saving data

- `src/core/store.js` writes about 0.3 seconds after a change, and at once on quit or Windows shutdown.
- It writes a temporary file and renames it, so a crash cannot leave half a file. The previous save is kept as `.bak`.
- A damaged file is copied to `.corrupt-<time>` before the backup is used. A file that cannot be read stops the app rather than starting empty.
- `normalize` in `src/core/actions.js` cleans everything loaded. For a new field, add its default and its check there so old files still open.
- Everything is saved in the project's `data/` folder (`DATA_DIR` in `src/app.js`), as the user asked.
- Never use, edit or delete the real `data/` folder in a test. Pass a temporary `dataDir` to `start`.
- An installer build would need another place, because its program files are packed and read-only.

Tests: `test/store.test.js`, and the normalize test in `test/actions.test.js`.

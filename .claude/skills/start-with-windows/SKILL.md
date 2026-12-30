---
name: start-with-windows
description: Change or fix the Start with Windows setting in Sticky Widget.
---

# Start with Windows

- Off by default. Switched from the panel footer or the tray menu; both use `setAutostart` in `src/app.js`.
- Windows holds the setting, not `data.json`. Always read it with `getAutostart`.
- When not packaged, the path is `electron.exe` and the project folder is an argument **without added quotes**: Electron quotes it, and doubled quotes gave "Unable to find Electron app" at sign-in. `repairAutostart` rewrites entries saved the old way. The same values must be used to read and to write, or it reads as off.
- If the project folder moves, the user must switch the setting off and on again.

Test only with the fake Electron in `test/app.test.js`, so the laptop's real startup list is not changed.

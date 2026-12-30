# Sticky Widget

A Windows desktop widget (Electron, plain JavaScript, no framework or build step).
A round floating button can be dragged anywhere; clicking it shows or hides one panel with
three tabs: Notes, Checklist and Reminders.

## Commands

- `npm test` runs every test in a few seconds. One file: `node --test test/panel.test.js`
- `npm run check:hidden` uses every feature in real Electron with hidden windows and temporary data (about 10 seconds)
- `npm run icons` redraws the files in `assets/`
- `npm start` or double-clicking `Start Widget.cmd` opens the app. **For the user only, see below.**

## Testing rule from the user

Test internally only. Do **not** launch the app, open windows, take screenshots or control the
screen on this laptop unless the user asks. Tests use a fake Electron (`test/app.test.js`) and a
simulated page (`test/panel.test.js`, jsdom). They cannot prove how things look, that real
Windows notifications appear, or how dragging feels, so say so instead of claiming it.

The user approved the hidden check (`scripts/hidden-check.js`) once. It shows nothing on screen, but ask
before running it again. It catches faults the simulated tests miss, so offer it after changes to
`src/app.js`, `src/preload.js` or `src/renderer/`. Its tray, notifications, shortcut and startup setting
are stand-ins, so those still need the user to confirm them.

## Layout

| Path | Role |
| --- | --- |
| `src/main.js` | Entry point; passes the real Electron to `app.js` |
| `src/app.js` | Main process: windows, dragging, tray, notifications, start with Windows |
| `src/preload.js` | The only bridge between pages and the main process (`window.widget`) |
| `src/core/actions.js` | State shape, validation, and every state change (`reduce`) |
| `src/core/reminders.js` | Due, repeat, snooze and complete logic |
| `src/core/store.js` | Saving to disk |
| `src/core/themes.js`, `src/renderer/themes.css` | Theme names and colours |
| `src/core/placement.js` | Screen geometry |
| `src/renderer/icons.js` | Ready-made icons, shared by both pages |
| `src/renderer/bubble.*` | Floating button page |
| `src/renderer/panel.*` | Panel page |
| `src/renderer/effect.*`, `genie.js` | See-through window that plays the open and close animation |

## Rules

- The main process owns the state. Pages send actions with `window.widget.dispatch`; they never save.
- `src/core` stays free of Electron, so it can be tested directly. Pass `now` in; keep it pure.
- Add a change as a handler in `actions.js`, and validate everything that comes from a page.
- Put user text on the page with `textContent` or `value`, never `innerHTML`.
- Never declare a top-level `widget` in a page script: `contextBridge` owns that name and the whole script stops.
- Keep `contextIsolation`, `sandbox` and the strict Content-Security-Policy.
- New stored fields need a default in `defaultState` and a check in `normalize`.
- Give redrawn controls a unique `data-key`, or they lose focus when the panel redraws.
- Every behaviour change gets a test. Feature details are in `.claude/skills/`.

## Data

`data/data.json` in this folder, with `data.json.bak` as the previous save. The folder is created
on the first save and ignored by git. (`DATA_DIR` in `src/app.js`; tests pass their own `dataDir`.)
The user's button icons are in `data/icons/`.
Electron still keeps its own cache in `%APPDATA%\Sticky Widget`, but no notes. These are the
user's real notes: never read, edit or delete them for testing. Tests use temporary folders.

## Installing packages behind HTTPS inspection

Security software or a company network that inspects HTTPS can make `npm install` fail slowly with `SELF_SIGNED_CERT_IN_CHAIN`. Export the certificates Windows
trusts to a temporary file and use it for that one command. Never turn off `strict-ssl`.

```powershell
node -e "const t=require('tls');require('fs').writeFileSync(process.argv[1],[...t.getCACertificates('system'),...t.getCACertificates('bundled')].join('\n'))" "$env:TEMP\ca.pem"
npm install --cafile "$env:TEMP\ca.pem"
$env:NODE_USE_SYSTEM_CA = '1'; node node_modules/electron/install.js
```

The last line downloads `electron.exe`, which `npm install` no longer does by itself.

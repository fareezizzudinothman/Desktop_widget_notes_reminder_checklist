# Sticky Widget

A small Windows desktop widget for notes, checklists and reminders. A round button floats on your
screen. Click it to open the panel, and click it again to close it.

<p>
  <img src="docs/images/button.png" width="64" alt="The round yellow button with a red badge showing 1">
</p>
<p>
  <img src="docs/images/notes.png" width="260" alt="Notes tab with three coloured notes">
  <img src="docs/images/checklist.png" width="260" alt="Checklist tab with two lists">
  <img src="docs/images/reminders.png" width="260" alt="Reminders tab with one reminder due now">
</p>

The pictures use sample notes.

## Install

You need Windows and [Node.js](https://nodejs.org) 24 (24.15 or newer).

1. Put this folder somewhere permanent, such as `Documents`. The widget runs from here.
2. Open the folder in File Explorer, click the address bar, type `powershell` and press Enter.
3. Run these two commands, one after the other. They need an internet connection.

   ```powershell
   npm.cmd install
   ```

   ```powershell
   node node_modules/electron/install.js
   ```

4. Double-click `Start Widget.cmd`. The round button appears near the right edge of your screen.

To open the widget whenever you sign in, tick **Start with Windows** at the bottom of the panel.
It can take a few seconds to appear after your desktop loads.

**Sharing the widget with someone?** Leave out the `data` folder, because it holds your own notes.

## Use

### Round button

- **Click** to open or close the panel.
- **Drag** to move it anywhere. It remembers its place.
- A **red number** shows how many reminders are waiting for you.

The panel is pulled into the button when it closes:

<img src="docs/images/animation.png" width="240" alt="The panel bending as it is pulled into the button">

### Notes

1. Type in the box and click **Add note**, or press Ctrl+Enter.
2. Click a coloured circle to change the note's colour.
3. Click the copy icon to copy the text.

To edit a note, click its text and type. Changes save by themselves.

### Checklist

1. Type a list name and click **Add**.
2. Type an item in the list and click **Add**.
3. Tick items as you finish them. **Clear done** removes the ticked ones.

### Reminders

1. Type what to be reminded about, then choose the date and time.
2. Choose **Once**, **Daily**, **Weekly** or **Monthly**.
3. If you want earlier alerts too, tick **1 day**, **1 week** or **30 days**.
4. Click **Add reminder**.

You always get an alert at the time you set. When one comes, open the Reminders tab and choose:

| Button | What it does |
| --- | --- |
| **Snooze 10 min** or **Snooze 1 hour** | Alerts you again later |
| **Got it** (early alerts only) | Stops this alert and keeps the later ones |
| **Done** | Finishes the reminder, or moves a repeating one to its next date |

The widget must be running to alert you. If you miss an alert while it is closed, you get it the
next time the widget starts.

### Top of the panel

- **Search** looks through notes, checklists and reminders together.
- **Pin** keeps the panel above other windows.
- **Settings** changes the theme and the button icon. You can also upload your own picture, which is
  cropped to a circle.
- **X** or the Esc key closes the panel. The widget keeps running.

<p>
  <img src="docs/images/settings.png" width="260" alt="Settings with eight themes and eight button icons">
  <img src="docs/images/notes-midnight.png" width="260" alt="Notes tab in the Midnight theme">
</p>

If you delete a note, list or reminder by mistake, click **Undo** within 7 seconds.

### Quit

Right-click the widget's icon near the clock and choose **Quit**. It may be behind the small **^** arrow.

## Your notes

Everything stays on your computer, in the `data` folder. To back it up, quit the widget and copy that
folder. The notes are not encrypted, so do not keep passwords in them.

## Problems

| Problem | What to do |
| --- | --- |
| I cannot find the button | Right-click the icon near the clock and choose **Bring button back to screen**. |
| "Sticky Widget is not installed yet" | Run both commands in [Install](#install) again. |
| It stopped starting with Windows after I moved the folder | Open it with `Start Widget.cmd`, then untick and tick **Start with Windows**. |
| No Windows notifications | In Windows **Settings > System > Notifications**, turn on notifications and check that **Do not disturb** is off. The red number still shows. |
| No animation | Turn on Windows **Settings > Accessibility > Visual effects > Animation effects**. |
| Install fails with `SELF_SIGNED_CERT_IN_CHAIN` | Your antivirus or company network is checking secure connections. See "Installing packages" in [CLAUDE.md](CLAUDE.md), or ask your IT team. |

## Remove

1. Untick **Start with Windows**, then quit the widget.
2. Delete this folder. **This also deletes your notes**, so copy the `data` folder first if you want them.
3. Delete the leftovers: **Sticky Widget** in the Start menu (right-click it and choose
   **Open file location**), and the folder `%APPDATA%\Sticky Widget`.

## For developers

Run the tests with `npm test`. The code layout and rules are in [CLAUDE.md](CLAUDE.md).

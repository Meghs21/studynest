# StudyNest Focus (Chrome extension)

Your solo Pomodoro timer and to-do list in the Chrome toolbar. Live study rooms stay in the StudyNest web app; the popup has a button that opens them.

## Features

- Pomodoro timer (focus / short / long break, custom lengths, 25/5 · 50/10 · 90/20 presets)
- Keeps running when the popup is closed (background alarm)
- Toolbar badge shows minutes left (coral = focus, teal = short break, blue = long break, `||` = paused)
- Desktop notification + chime when a phase ends
- 🎧 Focus sounds: rain, ocean, fireplace, white/pink/brown noise and a calm drone, with mixes (Rainy café, Beach, Deep focus, Cabin). Generated live, no audio files, and they keep playing when the popup is closed (via a hidden offscreen audio page)
- To-do list with progress bar and "🎯 focus on this task"
- Today's focus time vs. daily goal, and your streak
- **📌 Mini timer**: a small clock window with start/pause, skip and mute. Click **Keep on top of all windows** and it floats above every app (VS Code, PDFs, Word…) while you work
- Keyboard: **Alt+Shift+S** opens the popup, **Alt+Shift+P** starts/pauses the timer (change at `chrome://extensions/shortcuts`)

## Install (developer mode)

1. Build it: `npm run build:ext` (from the `studynest` folder). This creates `extension/dist`.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and choose the `extension/dist` folder.
5. Click the puzzle-piece icon in the toolbar and **pin** StudyNest Focus.

After changing the code, run `npm run build:ext` again and press the ↻ reload button on the extension's card.

## Notes

- Data is stored in Chrome (`chrome.storage.local`) on this computer. Syncing it with your StudyNest account is a possible next step.
- Permissions: `storage` (save your timer/tasks/sound mix), `alarms` (end-of-phase timer), `notifications`, `offscreen` (play sounds while the popup is closed). No access to the websites you visit.
- Set the web app address in ⚙️ once StudyNest is online so "open StudyNest rooms" points to it.

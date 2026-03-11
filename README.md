# HotkeyPlus

A desktop key remapping tool for Windows, built for MMORPG players who need remaps and combos that work in-game.

## Features

- **Key remapping** — 1-to-1, 1-to-many (simultaneous or sequence), repeat-while-held
- **Combo system** — multi-step key sequences with hold-to-repeat, toggle mode, chaining, auto-weave
- **Per-game profiles** — auto-switches based on foreground window process name
- **Chat detection** — auto-pauses remaps when typing in standard text inputs
- **Humanized timing** — Gaussian-distributed delays, staggered presses, randomized release order
- **System-wide** — low-level keyboard and mouse hooks work across all windows including games

## Tech Stack

Electron 34 + React 19 + TypeScript + [koffi](https://github.com/nicovince/koffi) (Win32 FFI — no native compilation needed)

## Setup

```bash
npm install
npm run build
npm start        # must run as Administrator for game compatibility
```

## Dev Mode

```bash
npm run dev      # Vite HMR + Electron
```

## Notes

- Requires **Administrator** — `SendInput` needs elevation to reach game windows (UIPI)
- Toggle hotkey (default: F12) pauses/resumes all remaps
- Config stored at `%APPDATA%/InputUtilService/config.json`

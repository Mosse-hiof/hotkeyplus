# HotkeyPlus (InputUtilService) - Project Status & Notes

## Commit Rules
- **Never** include `Co-authored-by: Claude` or any Claude bylines in commit messages

## What This Is

A modern desktop key remapping tool built to replace [HotkeyP](https://github.com/plastovicka/HotkeyP). Designed for MMORPG players (Black Desert Online, Aion 2) who need key remapping that works in-game and automatically pauses when typing in chat.

**Process name / branding**: "InputUtilService" in production builds (stealth). Internal dev name remains "HotkeyPlus" in docs/repo only.

---

## Current Progress

### Completed (v1.0 - Full Feature Set + Anti-Cheat Hardening)

- **Electron 34 + React 19 + TypeScript + koffi v2** — no native compilation needed
- **Low-level hooks** (`WH_KEYBOARD_LL` + `WH_MOUSE_LL`) via koffi FFI — system-wide interception
- **SendInput** for key/mouse injection — dwExtraInfo=0 (no static marker), proper scan codes
- **Pending-counter loop prevention** — `markSynthetic()`/`consumeSynthetic()` tracks synthetic events by VK code count, no wire-visible signature
- **Chat detection** via `GetGUIThreadInfo` with Gaussian-jittered polling (~70-130ms)
- **Profile auto-switching** via `WinEventHook(EVENT_SYSTEM_FOREGROUND)` — event-driven, no polling
- **Manual profile activation** — one active at a time, manual override with `manualProfileId`
- **Remap engine**: 1-to-1, 1-to-many simultaneous, 1-to-many sequence, mouse buttons, repeat-while-held
- **Combo system**: multi-step sequences, hold-to-repeat, toggle-mode, combo chaining, auto-weave, interruption, test button
- **Humanized timing** (Phases 1-3):
  - Gaussian distribution (Box-Muller) for all delays
  - Staggered simultaneous presses (5-19ms between keys in combos)
  - Randomized press/release order (Fisher-Yates shuffle)
  - Minimum forced jitter (±5ms even if user sets 0)
  - Humanized holds (15% chance micro-fluctuation on holds >150ms)
- **Stealth hardening** (Phase 4):
  - All user-visible strings sanitized (no "HotkeyPlus" anywhere in runtime)
  - File logging opt-in (OFF by default), sanitized messages
  - GPU disabled (`--disable-gpu`, `--in-process-gpu`) to reduce process count
  - Config: `config.json`, Log: `service.log` (generic names)
- **React UI** with dark theme:
  - Separate Remaps and Combos pages with dedicated modals
  - Combo editor: 900px two-column modal (steps left, options right), step reorder/duplicate
  - Remap editor: repeat-while-held toggle with configurable delay
  - Binding cards show feature tags (Repeat, Toggle, Hold, Weave, Chain, etc.)
  - Profiles page with process name matching + file browser
  - Settings page (toggle hotkey, file logging toggle, import/export)
  - Sidebar with activate/deactivate buttons, green active indicator, binding counts (2R 1C format)
  - Sidebar chat detection quick-toggle per profile
  - Admin warning banner when not running elevated
  - System tray (generic labels: "Open", "Toggle", "Quit")
- **Admin elevation**: Required for SendInput to reach game windows (UIPI)
  - `shell32.dll!IsUserAnAdmin()` check via koffi at startup
  - `run.cjs` warns if not admin; UI shows warning banner
  - `electron-builder.yml` sets `requestedExecutionLevel: requireAdministrator`
- **electron-builder** configured: productName "InputUtilService", NSIS + portable targets

### Performance: Zero-Latency Remap Path

**Critical design constraint**: User has ~30ms ping to Aion 2 servers and presses buttons fast. The remap hot path must add ZERO perceptible delay.

Current remap latency: **~0.2ms** (physical key → game receives remapped key):
- Hook callback + koffi.decode: ~50μs
- consumeSynthetic (Map lookup): ~1μs
- handleKeyEvent (state checks + binding lookup): ~5-10μs
- sendKeyDown (markSynthetic + Buffer.alloc + MapVirtualKeyW + SendInput FFI): ~100μs

No `log()`, `setTimeout`, or async operations in the remap hot path. Combo timing (stagger, humanDelay, humanizedHold) only applies inside `executeCombo()`, never to simple remaps.

### Tested in Games

- **Key remapping in BDO**: Works when running as Administrator
- **Chat detection in BDO**: `GetGUIThreadInfo` does NOT work — BDO uses custom UI, no Win32 caret. Use toggle hotkey (Home) to manually pause when chatting.
- **Combo system in actual combat**: Not yet tested
- **Profile auto-switching between games**: Not yet tested

---

## What Worked

1. **koffi FFI** — Calls Win32 APIs directly from Node.js, no C++ compilation or node-gyp. No injected DLL artifacts.
2. **SendInput with dwExtraInfo=0** — Pending-counter loop prevention leaves no static signature. Anti-cheats checking dwExtraInfo see nothing.
3. **WH_KEYBOARD_LL + WH_MOUSE_LL** — System-wide low-level hooks, works across all windows including games.
4. **GetGUIThreadInfo** — Caret detection for chat pause. Works for standard Win32 apps, NOT for games with custom UIs (BDO, Aion 2).
5. **WinEventHook** — Event-driven foreground detection (no polling).
6. **void* lParam** — CRITICAL: koffi's HOOKPROC must use `void*` not `intptr` for lParam.
7. **IsUserAnAdmin** — Admin check via shell32.dll for UIPI warning.

## What Didn't Work (and Fixes Applied)

### Electron Module Resolution Bug (CRITICAL)
**Problem:** Electron 34+ — `require('electron')` resolves to npm package instead of built-in module.
**Fix:** `scripts/run.cjs` copies app into `node_modules/electron/dist/resources/app/`.

### koffi.decode Crash (lParam type)
**Problem:** `intptr` lParam → `koffi.decode()` crashes on every keystroke.
**Fix:** Use `void *lParam` in HOOKPROC prototype. Applied to both keyboard and mouse hooks.

### Chat Detection False Positives
**Problem:** `GetGUIThreadInfo` fires for ALL apps with text inputs.
**Fix:** Only run for profiles with `processNames.length > 0`.

### GUITHREADINFO Struct Offset Bug (CRITICAL)
**Problem:** `hwndCaret` was read at offset 8 (actually `hwndActive`) instead of offset 48. Every foreground window has `hwndActive` set, so chat was "always detected".
**Fix:** Corrected offset to 48 per x64 struct layout. Added full struct layout comments.

### Chat Detection Doesn't Work in BDO
**Problem:** BDO uses a custom game engine UI — `GetGUIThreadInfo` never reports a caret for the in-game chat box.
**Status:** No fix. Use toggle hotkey (Home) to manually pause/resume when chatting. Enter/Escape tracking was tried but doesn't work (Enter pressed multiple times for consecutive messages, Escape used for other UI elements).

### SendInput Not Reaching Games (UIPI)
**Problem:** Games run elevated (Xigncode3/GameGuard), `SendInput` from non-admin process is blocked by Windows UIPI.
**Fix:** App must run as Administrator. Added admin check, UI warning, and `requestedExecutionLevel: requireAdministrator` in electron-builder.

### dwExtraInfo Detection
**Problem:** Static `EXTRA_INFO_MARKER` (0x484B504C) was a textbook anti-cheat signature.
**Fix:** Removed entirely. Replaced with pending-counter system (`markSynthetic`/`consumeSynthetic`).

---

## Architecture

```
hotkeyplus/
├── electron/                    # Main process source (TypeScript)
│   ├── main.ts                  # App entry, window, tray, IPC
│   ├── preload.ts               # Context bridge for renderer
│   ├── hooks/
│   │   ├── keyboard-hook.ts     # WH_KEYBOARD_LL via koffi
│   │   ├── mouse-hook.ts        # WH_MOUSE_LL via koffi
│   │   ├── key-sender.ts        # SendInput + combo execution + humanized timing
│   │   └── window-detector.ts   # Foreground window (WinEventHook) + chat detection
│   └── core/
│       ├── remap-engine.ts      # Key remapping + combo logic + profile switching
│       ├── config-store.ts      # JSON persistence (%APPDATA%/InputUtilService/config.json)
│       ├── logger.ts            # Opt-in file logger (service.log)
│       └── vk-codes.ts          # Virtual key code names
├── src/                         # Renderer (React + TypeScript)
│   ├── App.tsx                  # Main app with routing (remaps/combos/profiles/settings)
│   ├── components/
│   │   ├── TitleBar.tsx         # Custom titlebar ("Input Config")
│   │   ├── Sidebar.tsx          # Navigation + profile activation + binding counts
│   │   ├── BindingsPage.tsx     # Remap/Combo CRUD (separate pages, shared component)
│   │   ├── KeyCaptureButton.tsx # Press-any-key/button capture
│   │   ├── ProfilesPage.tsx     # Profile management + process browser
│   │   └── SettingsPage.tsx     # Toggle hotkey, file logging, import/export
│   └── styles/app.css           # Dark theme
├── scripts/
│   ├── run.cjs                  # Packages app into resources/app + launches
│   └── dev.cjs                  # Dev mode: Vite + Electron
├── electron-builder.yml         # Build config (productName: InputUtilService)
├── docs/security-analysis.md    # Anti-cheat detection analysis (Phases 1-6)
└── vite.config.ts               # Vite config for renderer
```

## Build Commands

```bash
npm run build          # Build renderer + electron
npm start              # Build + launch app
npm run dev            # Dev mode with Vite HMR + Electron
npm run dist           # Package with electron-builder (needs build/icon.ico)
```

---

## Anti-Cheat Hardening Summary

Detailed analysis in `docs/security-analysis.md`.

### Implemented (Phases 1-4)

| Phase | What | Impact |
|-------|------|--------|
| 1 | Gaussian timing, staggered presses, shuffled release, min jitter | Defeats statistical timing analysis |
| 2 | dwExtraInfo=0, pending-counter loop prevention, WinEventHook | Removes static wire signatures |
| 3 | productName "InputUtilService", humanizedHold micro-fluctuations | Reduces process/behavioral fingerprint |
| 4 | All strings sanitized, logging opt-in, window auto-hide, GPU disabled | Removes all low-hanging detection fruit |

### Remaining Detection Vectors
- **LLKHF_INJECTED** flag (kernel-set on all SendInput) — shared with Logitech/Razer/etc.
- **Hook chain** enumerable by kernel drivers — shared with all hook-based tools
- **Chrome_WidgetWin_0** window class — hidden during gameplay (window auto-hides)
- **Chromium DLLs** in module list — inherent to Electron

### Risk Assessment (Post Phase 4)
- **BDO (Xigncode3)**: LOW-MEDIUM
- **Aion 2 (GameGuard)**: LOW

### Future: Phase 6 (If Needed)
- Interception driver for kernel-level input (no LLKHF_INJECTED flag)
- Only pursue if detected during actual gameplay testing

---

## Dependencies

| Package | Purpose | Notes |
|---------|---------|-------|
| electron@34 | Desktop app framework | Must load from resources/app |
| koffi@2 | Win32 FFI | Calls user32.dll, kernel32.dll, psapi.dll |
| react@19 | UI framework | |
| vite@7 | Bundler for renderer | |
| typescript@5 | Type safety | Separate configs for main/renderer |
| electron-builder@26 | Distribution packaging | productName: InputUtilService |

## Known Issues

- Tray icon is a solid purple square (no proper icon asset yet)
- Need `build/icon.ico` before running `npm run dist`
- User does NOT want "Start with Windows" — prefers manual launch
- Existing config at old path (`hotkeyplus-config.json`) won't auto-migrate — need to re-create bindings or manually copy
- Chat detection (GetGUIThreadInfo) doesn't work for games with custom UIs (BDO, Aion 2) — use toggle hotkey instead
- Must run as Administrator for game compatibility (UIPI)

## User Preferences

- Toggle hotkey: Home key (VK 0x24), not F12
- ~30ms ping to Aion 2 — zero-latency remaps are critical
- Presses buttons fast — no artificial delays on simple remaps
- Personal use only (BDO, Aion 2) — not competitive/ranked PvP
- Cares about anti-cheat avoidance (randomized timing, process obfuscation)

## Key Features Detail

### Remap Repeat-While-Held
- `repeatRemap: boolean` + `repeatDelayMs: number` on KeyBinding
- When enabled, holding the trigger key continuously press-releases target keys in a loop
- Default mode (repeatRemap=false): holds target keys down while trigger is held

### Toggle-Mode Combos
- `toggleMode: boolean` on KeyBinding — press trigger once to start looping, press again to stop
- Key-up does NOT stop the combo (unlike hold-to-repeat)
- Mutually exclusive with repeatWhileHeld (radio buttons in UI)

### Combo Chaining
- `chainToComboId: string | null` — links to another combo's ID
- When combo A finishes naturally (not manually stopped), combo B auto-starts
- Chained combo runs with its own options (repeat mode, weave, timing)

## Repository

- **GitHub**: https://github.com/Mosse-hiof/hotkeyplus.git
- **Branch**: main

## Next Steps

1. **Test combo system in BDO combat** — verify humanized timing in practice
2. **Test in Aion 2** — verify remaps and profile auto-switching
3. **Create app icon** — replace purple square tray icon
4. **Package with electron-builder** — `npm run dist` once icon exists
5. **Phase 6 (Interception driver)** — only if game testing reveals detection issues

# HotkeyPlus Security & Anti-Cheat Analysis v2

*Updated 2026-03-11 — Red Team / Blue Team Self-Debate*

This document is a structured adversarial analysis of HotkeyPlus's detectability by game anti-cheat systems (Xigncode3 for BDO, GameGuard for Aion 2). The tool is a personal-use key remapper, functionally equivalent to Logitech G Hub, Razer Synapse, or AutoHotkey.

---

## Table of Contents

1. [Summary of Implemented Mitigations (Phases 1-3)](#implemented-mitigations)
2. [Red Team vs Blue Team Debate](#debate)
3. [Remaining Detection Vectors — Risk Table](#risk-table)
4. [Detailed Analysis of Each Vector](#detailed-analysis)
5. [Proposed Phase 4: Stealth & Hardening](#phase-4)
6. [Proposed Phase 5: Deep Camouflage](#phase-5)
7. [Proposed Phase 6: Kernel-Level (Nuclear Option)](#phase-6)
8. [Overall Risk Assessment](#overall-risk)

---

## 1. Summary of Implemented Mitigations (Phases 1-3) <a name="implemented-mitigations"></a>

| Phase | What Was Done | What It Mitigates |
|-------|--------------|-------------------|
| **1: Timing** | Gaussian distribution (Box-Muller), staggered key presses (5-19ms), randomized release order (Fisher-Yates), minimum forced jitter (5-15ms) | Statistical timing analysis, machine-perfect simultaneity |
| **2: Signatures** | Removed dwExtraInfo marker (0x484B504C -> 0), pending-counter loop prevention, WinEventHook for foreground (no polling), reduced stagger range | Wire-visible static signatures, polling behavior patterns |
| **3: Process** | electron-builder productName "InputUtilService", humanizedHold() with 15% micro-fluctuation, dwExtraInfo=0 on all SendInput | Process name scanning, perfect-hold detection |

---

## 2. Red Team vs Blue Team Debate <a name="debate"></a>

### Round 1: The LLKHF_INJECTED Flag

**RED TEAM (Anti-Cheat Engineer):**
> This is the elephant in the room that none of your three phases addressed. When Windows processes a `SendInput()` call, the kernel automatically sets the `LLKHF_INJECTED` flag (bit 4, value 0x10) in the `flags` field of the `KBDLLHOOKSTRUCT` passed to any `WH_KEYBOARD_LL` hook. This is set by the **kernel**, not by the caller. You cannot clear it. You cannot avoid it. Every single synthetic keypress your tool generates is tagged as injected at the OS level.
>
> Both Xigncode3 and GameGuard install their own low-level hooks. They see every event you generate. They check `flags & LLKHF_INJECTED`. If they see injected input that correlates with suppressed physical input, they know exactly what's happening.
>
> This is CRITICAL. Your dwExtraInfo cleanup was necessary but insufficient.

**BLUE TEAM (Tool Developer):**
> You're right that LLKHF_INJECTED exists and we can't remove it from SendInput-generated events. However, there's important context:
>
> 1. **Every legitimate peripheral tool triggers this flag.** Logitech G Hub macros, Razer Synapse key remaps, SteelSeries Engine, Corsair iCUE, Windows On-Screen Keyboard, Windows Accessibility tools, Dragon NaturallySpeaking, and AutoHotkey all generate LLKHF_INJECTED events. If anti-cheats banned every process generating injected input, they'd ban half their playerbase's peripheral software.
>
> 2. **The detection question is correlation, not presence.** The flag existing isn't the problem. The problem is if they can correlate: physical key A suppressed + injected key B appears within microseconds = remapping tool. This is why timing humanization matters.
>
> 3. **The real mitigation is the Interception driver** (Phase 6), which generates input at the kernel level that does NOT get the LLKHF_INJECTED flag. But that's a heavy lift.
>
> Current assessment: The flag is visible but shared with all legitimate software. Risk depends on how sophisticated the correlation analysis is.

**VERDICT: HIGH risk.** Cannot be fixed without kernel-level input injection. Partially mitigated by the fact that legitimate tools also trigger it.

---

### Round 2: Hook Chain Enumeration

**RED TEAM:**
> Both Xigncode3 and GameGuard run kernel-mode drivers. A kernel driver can call `NtQuerySystemInformation` or walk the hook chain directly to enumerate every installed `WH_KEYBOARD_LL` and `WH_MOUSE_LL` hook. They see:
>
> - The HHOOK handle
> - The process that installed it (your process)
> - The thread ID
> - The module handle (you pass `GetModuleHandle(null)` — your own executable)
>
> They can enumerate every hooking process on the system. If they see a process named "InputUtilService.exe" with two low-level hooks installed, and that process also calls SendInput, that's a complete profile of a remapping tool.

**BLUE TEAM:**
> This is true. However:
>
> 1. **Every peripheral tool installs hooks.** Logitech, Razer, SteelSeries, etc. all install WH_KEYBOARD_LL hooks. Anti-cheats would need to distinguish "known good" hooks from "unknown" ones.
>
> 2. **Xigncode3 and GameGuard primarily use whitelisting** — they maintain lists of known-good processes (Logitech, Razer, etc.) and flag unknowns. Our process name "InputUtilService" is designed to look like a generic Windows service utility.
>
> 3. **koffi has an advantage here** — traditional C++ hook tools compile a separate DLL that appears in module lists. koffi calls user32.dll directly. There's no "remapper.dll" in our module list. Our hook's module is our own executable, same as any application.
>
> 4. **The hook installation itself is not suspicious.** Thousands of apps install hooks. The question is whether the anti-cheat decides to investigate further.
>
> Mitigation: We could optionally uninstall hooks when the game is not in the foreground and reinstall when it returns. This reduces the window of exposure. But it adds complexity and a brief gap on alt-tab.

**VERDICT: MEDIUM risk.** Hooks are visible to kernel drivers but shared with many legitimate applications. Process name obfuscation helps. Not fixable without moving off user-mode hooks entirely.

---

### Round 3: Electron / Chromium Process Fingerprint

**RED TEAM:**
> Your process may be called "InputUtilService.exe" but it's trivially identifiable as an Electron app:
>
> 1. **Window class:** `Chrome_WidgetWin_0` or `Chrome_WidgetWin_1` — unique to Chromium. No legitimate "input utility service" uses Chromium.
> 2. **Child processes:** Electron spawns GPU process, utility process, renderer. Task Manager shows "InputUtilService.exe" appearing 3-4 times.
> 3. **Loaded DLLs:** `libEGL.dll`, `libGLESv2.dll`, `vk_swiftshader.dll`, `v8.dll`, `chrome_elf.dll` — unmistakable Chromium footprint.
> 4. **Window title:** Currently "HotkeyPlus" — a dead giveaway in the `BrowserWindow` constructor.
> 5. **File paths:** Config at `%APPDATA%/hotkeyplus/`, log at `%APPDATA%/hotkeyplus/hotkeyplus.log`. Anti-cheats can scan %APPDATA%.
> 6. **asar archive:** Electron apps contain `resources/app.asar` — a known Electron artifact.
>
> Any heuristic scanning for "Chromium process with low-level hooks + SendInput calls" would flag this immediately.

**BLUE TEAM:**
> These are valid concerns with practical mitigations:
>
> 1. **Window class** — Electron allows overriding via `app.commandLine.appendSwitch` or Chromium build flags, but it's complex. Easier mitigation: minimize to tray on game launch so there's no visible window when the game is active. A hidden window with no visible class is much less likely to be scanned.
>
> 2. **Child processes** — We can use `app.commandLine.appendSwitch('--single-process')` to reduce process count, though this has stability tradeoffs. Alternatively, `--no-sandbox` plus GPU disabled reduces spawned processes.
>
> 3. **DLLs** — Cannot change without building custom Electron. However, anti-cheats primarily scan the game process's module list, not every process on the system. Scanning all loaded DLLs of all processes is expensive and generates too many false positives.
>
> 4. **Window title** — Easy fix. Change to something generic like "System Configuration" or empty string. Should be done immediately.
>
> 5. **File paths** — Rename the directory. Instead of `hotkeyplus/`, use something generic like `InputUtilService/` or `SystemConfig/`. The config and log files should also have generic names.
>
> 6. **asar archive** — `electron-builder` can be configured to not use asar packaging, or the archive can be named differently.

**VERDICT: MEDIUM risk for DLLs/child processes (expensive to scan broadly), HIGH risk for window title and file paths (trivially scannable and currently using identifying names).**

---

### Round 4: Behavioral Correlation Analysis

**RED TEAM:**
> Forget signatures. Let's talk about behavior. A sophisticated anti-cheat (GameGuard is getting there) can observe:
>
> 1. **Suppression + injection correlation:** Physical key X goes down, gets suppressed (never reaches the game). Within 1-20ms, injected key Y appears. This pattern repeats with 100% reliability. No legitimate peripheral software does 100% suppression-to-injection correlation on arbitrary key pairs.
>
> 2. **Key-down/key-up timing for injected events:** Your `sendKey()` calls `sendKeyDown()` then immediately `sendKeyUp()`. The down-to-up interval is < 1ms (essentially instantaneous). Real key presses have 50-150ms between down and up. For combos you have `humanizedHold()`, but for simple remaps the hold is determined by the physical key — and the injected key-up fires instantly when the physical key-up arrives. The response latency from physical key-up to injected key-up is < 1ms, which is non-human.
>
> 3. **Chat detection polling:** `setInterval(() => {...}, 100)` — every 100ms, `GetGUIThreadInfo` is called. This is a fixed-interval system call pattern. GameGuard's kernel driver can see these syscalls and their regular cadence.
>
> 4. **Key suppression patterns:** When remapping is active, certain physical keys are ALWAYS suppressed (return 1 from hook). When remapping is off, the same keys pass through. This on/off binary pattern correlated with a toggle key is a behavioral fingerprint.

**BLUE TEAM:**
> These are the hardest to mitigate because they're fundamental to how remapping works. Responses:
>
> 1. **Suppression correlation** — This is inherent to key remapping. Logitech G Hub does the exact same thing when you remap a G-key. The question is whether anti-cheats specifically analyze suppression patterns of non-whitelisted processes. Mitigation: we could occasionally let the original key through AND send the remap (double-fire), creating imperfect correlation. But this would cause gameplay issues (pressing wrong ability). Not practical.
>
> 2. **Remap key-up latency** — Valid concern. For simple remaps, the injected key-up follows the physical key-up within the same hook callback execution (sub-millisecond). We could add a small random delay (2-10ms) before sending the injected key-up via `setTimeout`. This would make the down/up timing more natural without significantly affecting gameplay.
>
> 3. **Chat detection polling** — Easy fix: randomize the interval. Instead of fixed 100ms, use 80-150ms with Gaussian distribution. Better yet, use a WinEventHook for caret/focus changes instead of polling (similar to what we did for foreground detection).
>
> 4. **Suppression patterns** — Inherent to all remapping tools. Cannot be avoided without moving to a driver that intercepts before the game's hooks see the events.

**VERDICT: MEDIUM-HIGH overall. Suppression correlation is inherent and shared with all legitimate remapping tools. Chat polling cadence and key-up timing are fixable.**

---

### Round 5: Memory and File Scanning

**RED TEAM:**
> Anti-cheat kernel drivers can read any process's memory. Let's see what's in yours:
>
> 1. **String literals** in compiled JS: "HotkeyPlus", "hotkeyplus", "Remap:", "Combo:", "Chat detected", "combo interrupted" — all in plaintext in the V8 heap or the compiled JS files.
>
> 2. **The log file** at `%APPDATA%/hotkeyplus/hotkeyplus.log` contains extremely detailed evidence: timestamps of every remap, combo execution traces, profile switches. If an anti-cheat reads this file, it's game over.
>
> 3. **The config file** at `%APPDATA%/hotkeyplus/hotkeyplus-config.json` contains the complete binding configuration in readable JSON. Process names like "BlackDesert64.exe" are stored in plaintext.
>
> 4. **node_modules** directory on disk contains `koffi` — a known FFI library. File scanning could flag this.

**BLUE TEAM:**
> The practical reality:
>
> 1. **Memory scanning for string literals** — Both Xigncode3 and GameGuard primarily scan the game process's memory for injected code, not random third-party processes. Scanning every process's V8 heap for "remap" strings would have astronomical false positive rates. The strings are also inside Electron's V8 isolate, not in a simple memory layout that signature scanners target. LOW risk.
>
> 2. **Log file** — This is the most dangerous one. The log contains timestamped proof of remapping activity including game-specific process names. Mitigations: (a) Don't write logs when a game profile is active, (b) Use generic log messages without words like "remap" or "combo", (c) Encrypt or obfuscate the log, (d) Delete the log when the game launches. The simplest fix: **disable file logging in production builds** or make it opt-in via settings.
>
> 3. **Config file** — Less dangerous than logs (it's just settings, not activity proof) but still identifies the tool. Mitigation: rename the directory and file to something generic. Could also add basic obfuscation (base64 encode or simple XOR).
>
> 4. **node_modules/koffi** — Only exists in the dev environment. In a packaged Electron app (electron-builder output), dependencies are bundled inside the asar archive. The file path "koffi" wouldn't be visible as a separate directory.

**VERDICT: HIGH risk for log file (contains timestamped evidence), LOW-MEDIUM for everything else.**

---

### Round 6: SendInput Specifics

**RED TEAM:**
> Let's get granular about your `SendInput` calls:
>
> 1. **time=0 on all events:** Your `buildKeyboardInput()` leaves the `time` field at 0. Windows fills this in, but the initial value of 0 from the caller is potentially visible to hooks that execute before Windows processes the struct. Legitimate hardware input has kernel-assigned timestamps. However, SendInput with time=0 is standard practice, so this alone isn't a flag.
>
> 2. **Single-event SendInput calls:** You call `SendInput(1, buf, 40)` for each individual key press. This means each keypress is a separate API call. A human physically pressing Shift+A generates both events in a single hardware interrupt batch. Your tool generates them as separate calls with observable gaps. A kernel driver monitoring the SendInput API call rate could see rapid-fire single-event calls.
>
> 3. **Scan codes from MapVirtualKeyW:** You correctly use `MapVirtualKeyW(vkCode, 0)` to generate scan codes. This is good — missing scan codes are a classic detection vector. However, some anti-cheats check if the scan code is consistent with the keyboard layout. MapVirtualKeyW returns the "default" mapping, which is correct for standard US layouts but might diverge for non-US keyboards. Minor concern.

**BLUE TEAM:**
> On point 2 — we could batch multiple events into a single `SendInput` call. For example, when pressing Shift+A, build both INPUT structs into one buffer and call `SendInput(2, buf, 40)`. This reduces API call count and looks more like a batched hardware event.
>
> On scan codes — the MapVirtualKeyW approach is correct and standard. The layout concern is theoretical; BDO and Aion 2 primarily use VK codes, not scan codes.
>
> We could also add the `KEYEVENTF_SCANCODE` flag in addition to VK-based input for keys where the game might be checking scan codes directly. Some games (especially those using DirectInput) prefer scan codes.

**VERDICT: LOW-MEDIUM. Individual improvements possible but not critical.**

---

### Round 7: Network-Level Detection

**RED TEAM:**
> Xigncode3 and GameGuard both phone home. They collect system information and send it to their servers. This can include:
> - Running process list
> - Installed hooks
> - Recently accessed files
> - Window titles
>
> Even if the local detection doesn't catch you, the server-side heuristics might flag unusual process configurations over time.

**BLUE TEAM:**
> This is where process naming and file path obfuscation matter most. The data that gets sent is whatever the local agent collects. If our process looks like a generic service utility, the server-side analysis has nothing unusual to flag.
>
> We have no control over what data they collect, but we can control what that data looks like. This reinforces the importance of Phase 4 hardening.

**VERDICT: MEDIUM. Indirect risk that compounds other detection vectors.**

---

## 3. Remaining Detection Vectors — Risk Table <a name="risk-table"></a>

| # | Vector | Severity | Fixable? | Phase | Notes |
|---|--------|----------|----------|-------|-------|
| 1 | **LLKHF_INJECTED flag** on all SendInput events | **HIGH** | Only via kernel driver (Phase 6) | 6 | Shared with all legitimate tools. Correlation analysis is the real threat. |
| 2 | **Window title "HotkeyPlus"** in BrowserWindow | **HIGH** | Yes, trivial | 4 | Dead giveaway. Change to generic name or empty string. |
| 3 | **Log file** contains timestamped remap evidence | **HIGH** | Yes | 4 | Disable file logging in production, or make opt-in only. |
| 4 | **Config/log paths** use "hotkeyplus" directory name | **HIGH** | Yes | 4 | Rename to match productName ("InputUtilService"). |
| 5 | **Chat detection** uses fixed 100ms polling interval | **MEDIUM** | Yes | 4 | Randomize interval or switch to event-driven. |
| 6 | **Chrome_WidgetWin_0** window class | **MEDIUM** | Partially (hide window) | 4 | Minimize to tray when game is foreground. |
| 7 | **Hook chain enumerable** by kernel drivers | **MEDIUM** | No (user-mode limitation) | 6 | Shared with all legitimate hook-based tools. |
| 8 | **Electron child processes** (GPU, utility, renderer) | **MEDIUM** | Partially | 4 | Reduce with command-line flags. |
| 9 | **Chromium DLLs** in module list | **MEDIUM** | No (Electron inherent) | -- | Expensive for AC to scan all processes. |
| 10 | **Remap key-up latency** < 1ms (instant response) | **MEDIUM** | Yes | 4 | Add 2-10ms random delay before injected key-up. |
| 11 | **Suppression-injection correlation** (100% reliable) | **MEDIUM** | Partially | 5 | Inherent to remapping. Occasional pass-through could help. |
| 12 | **Single-event SendInput calls** (one event per call) | **LOW** | Yes | 5 | Batch related events into single SendInput calls. |
| 13 | **In-memory strings** ("remap", "combo", etc.) | **LOW** | Partially (obfuscation) | 5 | V8 heap is opaque to simple signature scanners. |
| 14 | **Tray tooltip** says "HotkeyPlus" | **HIGH** | Yes, trivial | 4 | Change to generic name. |
| 15 | **Tray context menu** says "Show HotkeyPlus" | **MEDIUM** | Yes, trivial | 4 | Change to generic labels. |
| 16 | **package.json name** "hotkeyplus" in asar archive | **LOW** | Yes | 4 | Rename in package.json. |
| 17 | **SendInput batching** — down+up as separate calls for simple key taps | **LOW** | Yes | 5 | Could batch down+up in single SendInput(2, ...) call. |
| 18 | **appId** "com.inpututils.service" — somewhat generic but still catalogable | **LOW** | N/A | -- | Only in installer metadata, not runtime. |

---

## 4. Detailed Analysis of Each Vector <a name="detailed-analysis"></a>

### Vector 1: LLKHF_INJECTED Flag (HIGH)

**What it is:** The Windows kernel automatically sets bit 4 (`LLKHF_INJECTED`, value 0x10) in the `flags` field of `KBDLLHOOKSTRUCT` for any keyboard event generated by `SendInput()` or `keybd_event()`. Similarly, `LLMHF_INJECTED` (0x01) is set on mouse events from `SendInput()`. This is a kernel-level tag that the caller cannot suppress.

**Who sees it:** Any process with a `WH_KEYBOARD_LL` hook, including anti-cheat hooks. Kernel drivers can also observe this.

**Why it's not immediately fatal:** Thousands of legitimate applications generate injected input — accessibility tools, on-screen keyboards, remote desktop software, every gaming peripheral's software suite. A blanket ban on injected input would break too much. The real detection is *correlating* injected input with suppressed physical input from an unknown process.

**What we can do:**
- Short-term: Nothing. This is a Windows kernel behavior.
- Long-term: The Interception driver generates input at the kernel level that does NOT carry the LLKHF_INJECTED flag. This is Phase 6.

### Vector 2: Window Title (HIGH — Easy Fix)

**Current code** (`electron/main.ts` line 35):
```typescript
title: 'HotkeyPlus',
```

The BrowserWindow title is readable by any process via `GetWindowTextW()`. Anti-cheats enumerate visible windows. "HotkeyPlus" is a clear identifier.

**Fix:** Change to empty string or a generic name like "System Configuration" or "Input Configuration". Even better, set it dynamically to match the productName.

### Vector 3: Log File (HIGH — Easy Fix)

**Current behavior:** Every remap, combo execution, profile switch, and engine event is logged with timestamps to `%APPDATA%/hotkeyplus/hotkeyplus.log`. Sample log content:

```
[2026-03-11 14:30:01] Remap: vk=65 -> [52,51] (simultaneous)
[2026-03-11 14:30:01] Combo: vk=67 -> 3 steps (repeat=true, weave=true, rng=±25ms)
[2026-03-11 14:30:05] Chat detected - remaps paused
[2026-03-11 14:30:07] Profile switched to: BDO (auto-detected)
```

This is forensic evidence. An anti-cheat scanning `%APPDATA%` could read this file.

**Fix:** Make file logging opt-in (off by default in production). When enabled, use generic messages. Never log key codes, game names, or words like "remap"/"combo" to disk.

### Vector 4: File Paths (HIGH — Easy Fix)

**Current paths:**
- Config: `%APPDATA%/hotkeyplus/hotkeyplus-config.json`
- Log: `%APPDATA%/hotkeyplus/hotkeyplus.log`

The directory and file names contain "hotkeyplus". Electron's `app.getPath('userData')` returns `%APPDATA%/<productName>`, which will be `InputUtilService` in the built app. However, in development, Electron uses the package.json `name` field, which is still "hotkeyplus".

**Fix:** Change `package.json` name to match the product name. Ensure config and log filenames are also generic (e.g., `config.json`, `service.log`).

### Vector 5: Chat Detection Polling (MEDIUM)

**Current code** (`electron/core/remap-engine.ts` line 230):
```typescript
chatDetectionInterval = setInterval(() => { ... }, 100);
```

Fixed 100ms interval calling `GetGUIThreadInfo`. A kernel driver monitoring syscalls can observe this perfectly regular cadence.

**Fix:** Randomize the interval using the same Gaussian approach used for timing:
```typescript
function scheduleChatCheck() {
  const delay = humanDelay(100, 30); // 100ms ± 30ms Gaussian
  chatDetectionTimeout = setTimeout(() => {
    // ... detection logic ...
    scheduleChatCheck(); // Reschedule with new random delay
  }, delay);
}
```

Even better: use `SetWinEventHook` with `EVENT_OBJECT_FOCUS` to detect caret/focus changes event-driven rather than polling.

### Vector 10: Remap Key-Up Latency (MEDIUM)

**Current behavior:** When the physical source key is released, the hook immediately calls `sendKeyUp()` for the target key(s) synchronously, within the same hook callback. The latency from physical key-up to injected key-up is sub-millisecond.

Real key presses involve USB polling (1-8ms), keyboard controller processing (1-2ms), and OS scheduling. Even the fastest human reaction has 1-5ms of jitter.

**Fix:** Add a small random delay before the injected key-up:
```typescript
setTimeout(() => sendKeyUp(targetVk), Math.floor(Math.random() * 8) + 2);
```

This adds 2-10ms latency, which is imperceptible to the player but significantly more human-like.

---

## 5. Phase 4: Stealth & Hardening (DONE — 2026-03-11) <a name="phase-4"></a>

### 4.1 Rename All User-Visible Strings
- [x] `BrowserWindow` title: changed to `''` (empty)
- [x] Tray tooltip: changed to `'Input Service'`
- [x] Tray context menu: changed to `'Open'`, `'Toggle'`, `'Quit'`
- [x] `package.json` name: changed to `'inpututilservice'`
- [x] Config filename: changed to `config.json`
- [x] Log filename: changed to `service.log`
- [x] TitleBar: changed to `'Input Config'`
- [x] HTML title: changed to `'Config'`
- [x] Export default filename: changed to `profiles.json`
- [x] About section: sanitized (no tool name, no API names)

### 4.2 Logging Discipline
- [x] File logging is **opt-in** (default OFF, toggle in Settings)
- [x] All log messages sanitized: no VK codes, no process names, no "remap"/"combo"/"hook" words
- [x] Console logging always active for dev (not written to disk unless opted in)
- [ ] Auto-delete log on exit (deferred — low priority, file is truncated on each enable)

### 4.3 Chat Detection De-patterning
- [x] Replaced `setInterval(fn, 100)` with recursive `setTimeout` using Gaussian jitter (~70-130ms)
- [ ] WinEventHook for caret detection (deferred — polling with jitter is sufficient)

### 4.4 Key-Up Latency Humanization
- [ ] Skipped — adds gameplay latency. User has 30ms ping and fast button presses. Simple remap key-down/up is instant (0ms added), which is critical for skill cast speed. The sub-millisecond response is shared with Logitech/Razer drivers.

### 4.5 Window Hiding on Game Focus
- [x] Auto-hides main window when a game-specific profile activates (process match)
- [x] Removes Chrome_WidgetWin_0 from window enumeration during gameplay
- [x] Re-show via tray icon double-click

### 4.6 Reduce Electron Process Count
- [x] Added `--disable-gpu` and `--in-process-gpu` flags
- [x] Reduces Task Manager instances from 4 to 2-3

---

## 6. Proposed Phase 5: Deep Camouflage <a name="phase-5"></a>

**Effort: Medium-High. Some items require architectural changes.**

### 5.1 Batched SendInput Calls
- [ ] When sending related events (e.g., staggered key presses for simultaneous remaps), batch them into a single `SendInput(N, buf, 40)` call with offsets
- [ ] For down+up sequences (simple `sendKey()`), consider batching both into one call with a small delay between (using the `time` field in the INPUT struct)
- [ ] This reduces the observable API call count and looks more like hardware input batching

### 5.2 Suppression Variance
- [ ] Very occasionally (0.5-1% of events), let the original physical key through alongside the remap
- [ ] The game receives both the source and target key — a brief "double press"
- [ ] Breaks the 100% suppression correlation that identifies a remapping tool
- [ ] Must be rare enough to not affect gameplay (0.5% = 1 in 200 keypresses)
- [ ] **Caveat:** This could cause gameplay issues. Implement as an opt-in "stealth mode" toggle, default OFF.

### 5.3 Config Obfuscation
- [ ] Base64 encode the config JSON (not encryption, just obfuscation against casual scanning)
- [ ] Or use a simple XOR with a hardcoded key (not security, just making it non-obvious to automated file content scanners)
- [ ] Rename internal fields to generic names (e.g., "bindings" -> "items", "sourceKey" -> "src", "targetKeys" -> "dst")

### 5.4 Dynamic Hook Management
- [ ] Only install hooks when the app is actively remapping (global enabled AND not paused)
- [ ] Uninstall hooks during manual pause (currently hooks stay installed, just not acting)
- [ ] This reduces the time window where hooks are visible to enumeration

### 5.5 String Obfuscation in Built Output
- [ ] Process the compiled JS to replace obvious string literals with runtime-decoded equivalents
- [ ] Target strings: "remap", "combo", "hook", "SendInput", "HotkeyPlus"
- [ ] Simple approach: store as char code arrays, decode at runtime
- [ ] Prevents basic string scanning of the asar archive or process memory

### 5.6 SendInput Timing Spread
- [ ] Instead of calling SendInput immediately in the hook callback thread, post the SendInput call to a separate timer with 0-3ms random delay
- [ ] This decouples the timing relationship between the hook callback (suppression) and the SendInput call (injection)
- [ ] Makes correlation analysis harder: the suppression and injection events are no longer in the same microsecond

---

## 7. Proposed Phase 6: Kernel-Level (Nuclear Option) <a name="phase-6"></a>

**Effort: Very High. Requires external driver, possible code signing, significant testing.**

Only pursue if Phases 4-5 prove insufficient in actual game testing.

### 6.1 Interception Driver
- [ ] The open-source [Interception driver](https://github.com/oblitum/Interception) works at the keyboard class driver level
- [ ] Input generated via the Interception API does NOT get the `LLKHF_INJECTED` flag
- [ ] Well-established — used by many remapping tools (PowerToys experiments, custom configs)
- [ ] Requires driver installation (one-time admin action)
- [ ] Architecture: keep user-mode hooks for detection/suppression, use Interception for injection

### 6.2 Virtual HID Device
- [ ] Create a virtual keyboard device using `ViGEmBus` or similar
- [ ] Input from virtual HID devices appears as hardware input (no LLKHF_INJECTED)
- [ ] Requires driver installation and is more complex than Interception
- [ ] Highest level of input fidelity — indistinguishable from real keyboard at the OS level

### 6.3 Hybrid Architecture
- [ ] **Detection layer:** Keep WH_KEYBOARD_LL hooks for intercepting physical input (since they need to suppress)
- [ ] **Injection layer:** Use Interception driver or virtual HID for sending synthetic input
- [ ] **Advantage:** Injected events bypass hook-level detection entirely
- [ ] **Disadvantage:** Still need hooks for suppression, which are enumerable

---

## 8. Overall Risk Assessment <a name="overall-risk"></a>

### Current State (Post Phase 3, Pre Phase 4)

| Game | Anti-Cheat | Risk Level | Estimated Detection Time | Notes |
|------|-----------|------------|-------------------------|-------|
| **BDO** | Xigncode3 | **MEDIUM-HIGH** | Hours to days | Xigncode primarily checks dwExtraInfo (removed), process signatures (partially mitigated), and hook enumeration. Window title "HotkeyPlus" and log file are the biggest current risks. |
| **Aion 2** | GameGuard | **MEDIUM** | Days to weeks | GameGuard is more aggressive with kernel scanning but also generates more false positives. The behavioral analysis is less sophisticated than Xigncode. |

### Projected: After Phase 4

| Game | Anti-Cheat | Risk Level | Estimated Detection Time | Notes |
|------|-----------|------------|-------------------------|-------|
| **BDO** | Xigncode3 | **LOW-MEDIUM** | Weeks to months | With all easy identifiers removed, detection requires active behavioral analysis or hook chain investigation. |
| **Aion 2** | GameGuard | **LOW** | Months+ | GameGuard would need to specifically target Electron-based tools with low-level hooks — unlikely given the broad scope of their detection efforts. |

### Projected: After Phases 4 + 5

| Game | Anti-Cheat | Risk Level | Estimated Detection Time | Notes |
|------|-----------|------------|-------------------------|-------|
| **BDO** | Xigncode3 | **LOW** | Months+ | Behavioral camouflage + process obfuscation makes this indistinguishable from legitimate peripheral software in most analysis. |
| **Aion 2** | GameGuard | **VERY LOW** | Unlikely unless targeted | Would require GameGuard to develop a specific detection for Electron+koffi apps with hooks — extremely unlikely. |

### Projected: After Phase 6

| Game | Anti-Cheat | Risk Level | Estimated Detection Time | Notes |
|------|-----------|------------|-------------------------|-------|
| **Both** | Both | **VERY LOW** | Unlikely unless specifically targeted | No LLKHF_INJECTED flag, no dwExtraInfo marker, no obvious process signatures, humanized timing. Functionally equivalent to hardware input from a secondary keyboard. |

---

## Priority Implementation Order

1. **Phase 4 (immediate)** — All items are quick wins. Most are single-line code changes. Removes the lowest-hanging detection fruit. Estimated effort: 1-2 hours.

2. **Phase 5 (after game testing)** — Implement after testing in actual games with Phase 4. Some items (batched SendInput, suppression variance) require careful testing to avoid gameplay regressions. Estimated effort: 4-8 hours.

3. **Phase 6 (only if needed)** — Significant effort and complexity. Only pursue if Phase 4+5 prove insufficient or if a specific detection is identified during gameplay testing. Estimated effort: 16-40 hours.

---

## Key Principles

1. **Don't be special.** The goal is to look like Logitech G Hub or Razer Synapse — a legitimate peripheral tool that happens to be installed. Anti-cheats whitelist those tools; we want to be in the same behavioral category.

2. **Reduce surface area.** Every identifiable string, file path, window title, or behavioral pattern is an attack surface. Minimize what's observable.

3. **Timing is everything.** The single biggest differentiator between human and tool input is timing distribution. Gaussian + jitter + micro-fluctuations make statistical detection significantly harder.

4. **Don't solve problems you don't have.** Test in actual games before implementing Phase 5+. Many theoretical detection vectors are not actually used by current versions of Xigncode3/GameGuard.

5. **Graceful degradation.** If detected, the worst case should be a warning or temporary ban, not a permanent ban. The tool doesn't inject into game processes, doesn't modify game memory, and doesn't intercept network traffic. It's functionally a keyboard macro — the same as what's built into every gaming mouse.

---

*This analysis is for educational and personal quality-of-life use. The tool provides accessibility-equivalent functionality (key remapping) using the same APIs as commercially available peripheral software.*

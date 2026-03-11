/**
 * Low-level keyboard hook using Windows WH_KEYBOARD_LL via koffi FFI.
 * This intercepts ALL keyboard input system-wide, including in games.
 * We can suppress (eat) original keys and send replacements via SendInput.
 */
import koffi from 'koffi';
import { logError, log } from '../core/logger';
import { consumeSynthetic } from './key-sender';

// --- Win32 type definitions ---
const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');

// Struct definitions
const KBDLLHOOKSTRUCT = koffi.struct('KBDLLHOOKSTRUCT', {
  vkCode: 'uint32',
  scanCode: 'uint32',
  flags: 'uint32',
  time: 'uint32',
  dwExtraInfo: 'uintptr',
});

const POINT = koffi.struct('POINT', {
  x: 'long',
  y: 'long',
});

const MSG = koffi.struct('MSG', {
  hwnd: 'void*',
  message: 'uint32',
  wParam: 'uintptr',
  lParam: 'intptr',
  time: 'uint32',
  pt: POINT,
});

// Callback type for hook procedure
// lParam must be void* (not intptr) so koffi passes it as an external pointer
// that koffi.decode() can work with
const HOOKPROC = koffi.proto('intptr __stdcall HookProc(int nCode, uintptr wParam, void *lParam)');

// Win32 function declarations
const SetWindowsHookExW = user32.func('__stdcall', 'SetWindowsHookExW', 'void*', ['int', koffi.pointer(HOOKPROC), 'void*', 'uint32']);
const UnhookWindowsHookEx = user32.func('__stdcall', 'UnhookWindowsHookEx', 'bool', ['void*']);
const CallNextHookEx = user32.func('__stdcall', 'CallNextHookEx', 'intptr', ['void*', 'int', 'uintptr', 'void*']);
const GetMessageW = user32.func('__stdcall', 'GetMessageW', 'int', [koffi.out(koffi.pointer(MSG)), 'void*', 'uint32', 'uint32']);
const TranslateMessage = user32.func('__stdcall', 'TranslateMessage', 'bool', [koffi.pointer(MSG)]);
const DispatchMessageW = user32.func('__stdcall', 'DispatchMessageW', 'intptr', [koffi.pointer(MSG)]);
const GetModuleHandleW = kernel32.func('__stdcall', 'GetModuleHandleW', 'void*', ['void*']);

// Constants
const WH_KEYBOARD_LL = 13;
const WM_KEYDOWN = 0x0100;
const WM_KEYUP = 0x0101;
const WM_SYSKEYDOWN = 0x0104;
const WM_SYSKEYUP = 0x0105;
const HC_ACTION = 0;

export type KeyEventCallback = (
  vkCode: number,
  scanCode: number,
  isKeyDown: boolean,
  isInjected: boolean
) => boolean; // return true to suppress the key

let hookHandle: any = null;
let callback: KeyEventCallback | null = null;
let hookInstalled = false;

// The actual hook procedure called by Windows for every key event
let hookProc: any = null;

function createHookProc(): any {
  return koffi.register((nCode: number, wParam: number, lParam: any): number => {
    try {
      if (nCode === HC_ACTION && callback) {
        // Read the KBDLLHOOKSTRUCT from lParam (now an external pointer)
        const kbd = koffi.decode(lParam, KBDLLHOOKSTRUCT);

        const isKeyDown = wParam === WM_KEYDOWN || wParam === WM_SYSKEYDOWN;

        // Check if this is our own synthetic event via pending counter
        if (consumeSynthetic(kbd.vkCode)) {
          // It's ours — pass through without processing
          return CallNextHookEx(null, nCode, wParam, lParam) as number;
        }

        const suppress = callback(kbd.vkCode, kbd.scanCode, isKeyDown, false);
        if (suppress) {
          return 1; // Suppress the key - don't pass to other hooks or the app
        }
      }
    } catch (err) {
      logError('Hook callback error:', err);
      // On error, ALWAYS pass the key through — never eat keys on failure
    }

    return CallNextHookEx(null, nCode, wParam, lParam) as number;
  }, koffi.pointer(HOOKPROC));
}

export function installHook(cb: KeyEventCallback): boolean {
  if (hookInstalled) return true;

  callback = cb;
  hookProc = createHookProc();

  const hModule = GetModuleHandleW(null);
  hookHandle = SetWindowsHookExW(WH_KEYBOARD_LL, hookProc, hModule, 0);

  if (!hookHandle) {
    logError('Failed to install keyboard hook');
    return false;
  }

  hookInstalled = true;
  log('KB listener installed');
  return true;
}

export function uninstallHook(): void {
  if (hookHandle) {
    UnhookWindowsHookEx(hookHandle);
    hookHandle = null;
    hookInstalled = false;
    callback = null;
    log('KB listener removed');
  }
}

export function isHookInstalled(): boolean {
  return hookInstalled;
}

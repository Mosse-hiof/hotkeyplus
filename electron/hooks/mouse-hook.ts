/**
 * Low-level mouse hook using Windows WH_MOUSE_LL via koffi FFI.
 * Intercepts mouse button events system-wide for remapping.
 */
import koffi from 'koffi';
import { logError, log } from '../core/logger';
import { consumeSynthetic } from './key-sender';

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');

const MSLLHOOKSTRUCT = koffi.struct('MSLLHOOKSTRUCT', {
  x: 'long',
  y: 'long',
  mouseData: 'uint32',
  flags: 'uint32',
  time: 'uint32',
  dwExtraInfo: 'uintptr',
});

const MOUSEHOOKPROC = koffi.proto('intptr __stdcall MouseHookProc(int nCode, uintptr wParam, void *lParam)');

const SetWindowsHookExW = user32.func('__stdcall', 'SetWindowsHookExW', 'void*', ['int', koffi.pointer(MOUSEHOOKPROC), 'void*', 'uint32']);
const UnhookWindowsHookEx = user32.func('__stdcall', 'UnhookWindowsHookEx', 'bool', ['void*']);
const CallNextHookEx = user32.func('__stdcall', 'CallNextHookEx', 'intptr', ['void*', 'int', 'uintptr', 'void*']);
const GetModuleHandleW = kernel32.func('__stdcall', 'GetModuleHandleW', 'void*', ['void*']);

const WH_MOUSE_LL = 14;
const HC_ACTION = 0;

// Mouse messages
const WM_LBUTTONDOWN = 0x0201;
const WM_LBUTTONUP = 0x0202;
const WM_RBUTTONDOWN = 0x0204;
const WM_RBUTTONUP = 0x0205;
const WM_MBUTTONDOWN = 0x0207;
const WM_MBUTTONUP = 0x0208;
const WM_XBUTTONDOWN = 0x020B;
const WM_XBUTTONUP = 0x020C;

// VK codes for mouse buttons
const VK_LBUTTON = 0x01;
const VK_RBUTTON = 0x02;
const VK_MBUTTON = 0x04;
const VK_XBUTTON1 = 0x05;
const VK_XBUTTON2 = 0x06;

export type MouseEventCallback = (
  vkCode: number,
  isDown: boolean,
  isInjected: boolean
) => boolean; // return true to suppress

let hookHandle: any = null;
let callback: MouseEventCallback | null = null;
let hookInstalled = false;
let hookProc: any = null;

function msgToVk(wParam: number, mouseData: number): { vk: number; isDown: boolean } | null {
  switch (wParam) {
    case WM_LBUTTONDOWN: return { vk: VK_LBUTTON, isDown: true };
    case WM_LBUTTONUP: return { vk: VK_LBUTTON, isDown: false };
    case WM_RBUTTONDOWN: return { vk: VK_RBUTTON, isDown: true };
    case WM_RBUTTONUP: return { vk: VK_RBUTTON, isDown: false };
    case WM_MBUTTONDOWN: return { vk: VK_MBUTTON, isDown: true };
    case WM_MBUTTONUP: return { vk: VK_MBUTTON, isDown: false };
    case WM_XBUTTONDOWN: {
      const btn = (mouseData >> 16) & 0xFFFF;
      return { vk: btn === 1 ? VK_XBUTTON1 : VK_XBUTTON2, isDown: true };
    }
    case WM_XBUTTONUP: {
      const btn = (mouseData >> 16) & 0xFFFF;
      return { vk: btn === 1 ? VK_XBUTTON1 : VK_XBUTTON2, isDown: false };
    }
    default: return null;
  }
}

function createMouseHookProc(): any {
  return koffi.register((nCode: number, wParam: number, lParam: any): number => {
    try {
      if (nCode === HC_ACTION && callback) {
        const mll = koffi.decode(lParam, MSLLHOOKSTRUCT);
        const evt = msgToVk(wParam, mll.mouseData);

        if (evt) {
          // Check if this is our own synthetic event via pending counter
          if (consumeSynthetic(evt.vk)) {
            return CallNextHookEx(null, nCode, wParam, lParam) as number;
          }

          const suppress = callback(evt.vk, evt.isDown, false);
          if (suppress) return 1;
        }
      }
    } catch (err) {
      logError('Mouse hook callback error:', err);
    }

    return CallNextHookEx(null, nCode, wParam, lParam) as number;
  }, koffi.pointer(MOUSEHOOKPROC));
}

export function installMouseHook(cb: MouseEventCallback): boolean {
  if (hookInstalled) return true;

  callback = cb;
  hookProc = createMouseHookProc();

  const hModule = GetModuleHandleW(null);
  hookHandle = SetWindowsHookExW(WH_MOUSE_LL, hookProc, hModule, 0);

  if (!hookHandle) {
    logError('Failed to install mouse hook');
    return false;
  }

  hookInstalled = true;
  log('MS listener installed');
  return true;
}

export function uninstallMouseHook(): void {
  if (hookHandle) {
    UnhookWindowsHookEx(hookHandle);
    hookHandle = null;
    hookInstalled = false;
    callback = null;
    log('MS listener removed');
  }
}

/**
 * Detects the foreground window and its properties.
 * Used for per-app profiles and chat detection.
 */
import koffi from 'koffi';
import { log, logError } from '../core/logger';

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');
const psapi = koffi.load('psapi.dll');

// Win32 functions
const GetForegroundWindow = user32.func('__stdcall', 'GetForegroundWindow', 'void*', []);
const GetWindowTextW = user32.func('__stdcall', 'GetWindowTextW', 'int', ['void*', 'str16', 'int']);
const GetClassNameW = user32.func('__stdcall', 'GetClassNameW', 'int', ['void*', 'str16', 'int']);
const GetWindowThreadProcessId = user32.func('__stdcall', 'GetWindowThreadProcessId', 'uint32', ['void*', 'uint32 *']);
const GetFocus = user32.func('__stdcall', 'GetFocus', 'void*', []);
const GetGUIThreadInfo = user32.func('__stdcall', 'GetGUIThreadInfo', 'bool', ['uint32', 'void*']);
const AttachThreadInput = user32.func('__stdcall', 'AttachThreadInput', 'bool', ['uint32', 'uint32', 'bool']);
const GetCurrentThreadId = kernel32.func('__stdcall', 'GetCurrentThreadId', 'uint32', []);
const RealGetWindowClassW = user32.func('__stdcall', 'RealGetWindowClassW', 'uint32', ['void*', 'str16', 'uint32']);
const OpenProcess = kernel32.func('__stdcall', 'OpenProcess', 'void*', ['uint32', 'bool', 'uint32']);
const CloseHandle = kernel32.func('__stdcall', 'CloseHandle', 'bool', ['void*']);
const GetModuleFileNameExW = psapi.func('__stdcall', 'GetModuleFileNameExW', 'uint32', ['void*', 'void*', 'str16', 'uint32']);

// WinEventHook for foreground window change detection
const WINEVENTPROC = koffi.proto('void __stdcall WinEventProc(void* hWinEventHook, uint32 event, void* hwnd, long idObject, long idChild, uint32 idEventThread, uint32 dwmsEventTime)');
const SetWinEventHook = user32.func('__stdcall', 'SetWinEventHook', 'void*', ['uint32', 'uint32', 'void*', koffi.pointer(WINEVENTPROC), 'uint32', 'uint32', 'uint32']);
const UnhookWinEvent = user32.func('__stdcall', 'UnhookWinEvent', 'bool', ['void*']);

const EVENT_SYSTEM_FOREGROUND = 0x0003;
const WINEVENT_OUTOFCONTEXT = 0x0000;

export interface WindowInfo {
  hwnd: any;
  title: string;
  className: string;
  processId: number;
  threadId: number;
}

export function getForegroundWindowInfo(): WindowInfo | null {
  const hwnd = GetForegroundWindow();
  if (!hwnd) return null;

  const titleBuf = Buffer.alloc(512);
  GetWindowTextW(hwnd, titleBuf, 256);
  const title = titleBuf.toString('utf16le').replace(/\0.*/, '');

  const classBuf = Buffer.alloc(512);
  GetClassNameW(hwnd, classBuf, 256);
  const className = classBuf.toString('utf16le').replace(/\0.*/, '');

  const pidBuf = [0];
  const threadId = GetWindowThreadProcessId(hwnd, pidBuf);
  const processId = pidBuf[0];

  return { hwnd, title, className, processId, threadId };
}

/**
 * Attempts to detect if a text input field is currently focused
 * in the foreground window. Uses GetGUIThreadInfo to check for
 * a caret (text cursor) which indicates text input is active.
 */
export function isTextInputActive(): boolean {
  const fgInfo = getForegroundWindowInfo();
  if (!fgInfo) return false;

  // GUITHREADINFO struct layout on x64 (72 bytes total):
  //   0: cbSize      (DWORD, 4 bytes)
  //   4: flags       (DWORD, 4 bytes)
  //   8: hwndActive  (HWND, 8 bytes)
  //  16: hwndFocus   (HWND, 8 bytes)
  //  24: hwndCapture (HWND, 8 bytes)
  //  32: hwndMenuOwner (HWND, 8 bytes)
  //  40: hwndMoveSize  (HWND, 8 bytes)
  //  48: hwndCaret     (HWND, 8 bytes)
  //  56: rcCaret       (RECT, 16 bytes)
  const buf = Buffer.alloc(72, 0);
  buf.writeUInt32LE(72, 0); // cbSize

  const success = GetGUIThreadInfo(fgInfo.threadId, buf);
  if (!success) return false;

  // Check flags for GUI_CARETBLINKING
  const flags = buf.readUInt32LE(4);
  const GUI_CARETBLINKING = 0x0001;
  if (flags & GUI_CARETBLINKING) return true;

  // Check hwndCaret at correct offset (48) — non-null means a text caret exists
  const hwndCaret = buf.readBigUInt64LE(48);
  if (hwndCaret !== 0n) return true;

  return false;
}

/**
 * Get the executable name of the foreground process.
 */
export function getForegroundProcessName(): string | null {
  const fgInfo = getForegroundWindowInfo();
  if (!fgInfo) return null;

  try {
    const PROCESS_QUERY_INFORMATION = 0x0400;
    const PROCESS_VM_READ = 0x0010;

    const handle = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, false, fgInfo.processId);
    if (!handle) return null;

    const nameBuf = Buffer.alloc(1024);
    const len = GetModuleFileNameExW(handle, null, nameBuf, 512);
    CloseHandle(handle);

    if (len === 0) return null;

    const fullPath = nameBuf.toString('utf16le').replace(/\0.*/, '');
    // Return just the filename
    return fullPath.split('\\').pop() || fullPath;
  } catch {
    return null;
  }
}

// --- Foreground monitor via WinEventHook ---

let foregroundHook: any = null;
let foregroundCallback: ((processName: string) => void) | null = null;
let winEventProc: any = null;

/**
 * Start monitoring foreground window changes via WinEventHook.
 * Fires callback with the process name whenever the foreground window changes.
 * Much stealthier than polling — only reacts to actual window changes.
 */
export function startForegroundMonitor(callback: (processName: string) => void): boolean {
  if (foregroundHook) return true;
  foregroundCallback = callback;

  winEventProc = koffi.register(
    (_hook: any, _event: number, _hwnd: any, _idObj: number, _idChild: number, _thread: number, _time: number) => {
      try {
        const processName = getForegroundProcessName();
        if (processName && foregroundCallback) {
          foregroundCallback(processName);
        }
      } catch (err) {
        logError('Foreground monitor error:', err);
      }
    },
    koffi.pointer(WINEVENTPROC)
  );

  foregroundHook = SetWinEventHook(
    EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND,
    null, winEventProc, 0, 0, WINEVENT_OUTOFCONTEXT
  );

  if (!foregroundHook) {
    logError('Failed to install foreground monitor');
    return false;
  }

  log('Foreground monitor installed');
  return true;
}

export function stopForegroundMonitor(): void {
  if (foregroundHook) {
    UnhookWinEvent(foregroundHook);
    foregroundHook = null;
    foregroundCallback = null;
    winEventProc = null;
    log('Foreground monitor stopped');
  }
}

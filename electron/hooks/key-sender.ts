/**
 * Send synthetic key and mouse events using the modern SendInput() API.
 * Uses pending-counter loop prevention instead of dwExtraInfo markers.
 */
import koffi from 'koffi';

const user32 = koffi.load('user32.dll');

const SendInput = user32.func('__stdcall', 'SendInput', 'uint32', ['uint32', 'void*', 'int']);
const MapVirtualKeyW = user32.func('__stdcall', 'MapVirtualKeyW', 'uint32', ['uint32', 'uint32']);

// Constants
const INPUT_MOUSE = 0;
const INPUT_KEYBOARD = 1;
const KEYEVENTF_KEYUP = 0x0002;
const KEYEVENTF_EXTENDEDKEY = 0x0001;

// Mouse event flags
const MOUSEEVENTF_LEFTDOWN = 0x0002;
const MOUSEEVENTF_LEFTUP = 0x0004;
const MOUSEEVENTF_RIGHTDOWN = 0x0008;
const MOUSEEVENTF_RIGHTUP = 0x0010;
const MOUSEEVENTF_MIDDLEDOWN = 0x0020;
const MOUSEEVENTF_MIDDLEUP = 0x0040;
const MOUSEEVENTF_XDOWN = 0x0080;
const MOUSEEVENTF_XUP = 0x0100;

// Mouse button VK codes
const VK_LBUTTON = 0x01;
const VK_RBUTTON = 0x02;
const VK_MBUTTON = 0x04;
const VK_XBUTTON1 = 0x05;
const VK_XBUTTON2 = 0x06;

const MOUSE_VKS = new Set([VK_LBUTTON, VK_RBUTTON, VK_MBUTTON, VK_XBUTTON1, VK_XBUTTON2]);

export function isMouseButton(vkCode: number): boolean {
  return MOUSE_VKS.has(vkCode);
}

// Extended keys that require the KEYEVENTF_EXTENDEDKEY flag
const EXTENDED_KEYS = new Set([
  0x21, 0x22, 0x23, 0x24, // PageUp, PageDown, End, Home
  0x25, 0x26, 0x27, 0x28, // Arrow keys
  0x2D, 0x2E,             // Insert, Delete
  0x5B, 0x5C,             // LWin, RWin
  0x5D,                   // Apps
  0x6F,                   // Numpad Divide
  0xA1, 0xA3, 0xA5,      // RShift, RCtrl, RAlt
]);

// --- Pending synthetic event tracking (replaces dwExtraInfo marker) ---
// Tracks how many synthetic events we've sent per VK code that haven't
// been consumed by the hook yet. This prevents infinite loops without
// leaving a static signature in dwExtraInfo.
const pendingSynthetic = new Map<number, number>();

function markSynthetic(vkCode: number): void {
  pendingSynthetic.set(vkCode, (pendingSynthetic.get(vkCode) || 0) + 1);
}

/**
 * Check if a VK code has a pending synthetic event. If so, consume it
 * (decrement counter) and return true. Called by hooks to identify
 * our own injected events without relying on dwExtraInfo.
 */
export function consumeSynthetic(vkCode: number): boolean {
  const count = pendingSynthetic.get(vkCode) || 0;
  if (count > 0) {
    if (count === 1) pendingSynthetic.delete(vkCode);
    else pendingSynthetic.set(vkCode, count - 1);
    return true;
  }
  return false;
}

/**
 * Build a raw INPUT structure buffer for a keyboard event.
 * On 64-bit Windows, sizeof(INPUT) = 40 bytes.
 * dwExtraInfo is left at 0 — loop prevention uses pending counter instead.
 */
function buildKeyboardInput(vkCode: number, isKeyUp: boolean): Buffer {
  const buf = Buffer.alloc(40, 0);

  buf.writeUInt32LE(INPUT_KEYBOARD, 0);

  const scanCode = MapVirtualKeyW(vkCode, 0);
  let flags = 0;

  if (isKeyUp) flags |= KEYEVENTF_KEYUP;
  if (EXTENDED_KEYS.has(vkCode)) flags |= KEYEVENTF_EXTENDEDKEY;

  buf.writeUInt16LE(vkCode, 8);
  buf.writeUInt16LE(scanCode, 10);
  buf.writeUInt32LE(flags, 12);
  // time = 0, dwExtraInfo = 0 (no marker)

  return buf;
}

/**
 * Build a raw INPUT structure buffer for a mouse event.
 * dwExtraInfo is left at 0 — loop prevention uses pending counter instead.
 */
function buildMouseInput(vkCode: number, isUp: boolean): Buffer {
  const buf = Buffer.alloc(40, 0);

  buf.writeUInt32LE(INPUT_MOUSE, 0);

  let flags = 0;
  let mouseData = 0;

  switch (vkCode) {
    case VK_LBUTTON:
      flags = isUp ? MOUSEEVENTF_LEFTUP : MOUSEEVENTF_LEFTDOWN;
      break;
    case VK_RBUTTON:
      flags = isUp ? MOUSEEVENTF_RIGHTUP : MOUSEEVENTF_RIGHTDOWN;
      break;
    case VK_MBUTTON:
      flags = isUp ? MOUSEEVENTF_MIDDLEUP : MOUSEEVENTF_MIDDLEDOWN;
      break;
    case VK_XBUTTON1:
      flags = isUp ? MOUSEEVENTF_XUP : MOUSEEVENTF_XDOWN;
      mouseData = 1;
      break;
    case VK_XBUTTON2:
      flags = isUp ? MOUSEEVENTF_XUP : MOUSEEVENTF_XDOWN;
      mouseData = 2;
      break;
  }

  // MOUSEINPUT at offset 8: dx(4), dy(4), mouseData(4), dwFlags(4), time(4), dwExtraInfo(8)
  buf.writeInt32LE(0, 8);        // dx
  buf.writeInt32LE(0, 12);       // dy
  buf.writeUInt32LE(mouseData, 16); // mouseData
  buf.writeUInt32LE(flags, 20);  // dwFlags
  // time = 0, dwExtraInfo = 0 (no marker)

  return buf;
}

/**
 * Send a single input event (down + up). Works for both keyboard and mouse.
 */
export function sendKey(vkCode: number): void {
  sendKeyDown(vkCode);
  sendKeyUp(vkCode);
}

/**
 * Send key/button down event.
 */
export function sendKeyDown(vkCode: number): void {
  markSynthetic(vkCode);
  const buf = isMouseButton(vkCode)
    ? buildMouseInput(vkCode, false)
    : buildKeyboardInput(vkCode, false);
  SendInput(1, buf, 40);
}

/**
 * Send key/button up event.
 */
export function sendKeyUp(vkCode: number): void {
  markSynthetic(vkCode);
  const buf = isMouseButton(vkCode)
    ? buildMouseInput(vkCode, true)
    : buildKeyboardInput(vkCode, true);
  SendInput(1, buf, 40);
}

/**
 * Send multiple keys simultaneously (all down, then all up).
 */
export function sendKeysSimultaneous(vkCodes: number[]): void {
  for (const vk of vkCodes) {
    sendKeyDown(vk);
  }
  for (const vk of [...vkCodes].reverse()) {
    sendKeyUp(vk);
  }
}

/**
 * Send multiple keys in sequence (press and release each one).
 */
export function sendKeysSequence(vkCodes: number[], delayMs: number = 10): void {
  let i = 0;
  const sendNext = () => {
    if (i < vkCodes.length) {
      sendKey(vkCodes[i]);
      i++;
      if (i < vkCodes.length) {
        setTimeout(sendNext, delayMs);
      }
    }
  };
  sendNext();
}

/**
 * Execute a combo: a sequence of steps where each step presses multiple keys
 * simultaneously, holds them, then releases before the next step.
 */
export interface ComboStep {
  keys: number[];        // VK codes to press simultaneously
  holdMs: number;        // How long to hold (ms)
  delayAfterMs: number;  // Delay after releasing before next step (ms)
  varianceMs: number;    // Per-step ± random variance (0 = use global)
}

export interface ComboOptions {
  repeatWhileHeld?: boolean;   // Loop combo until shouldStop() returns true
  autoWeave?: boolean;         // Insert a key press between steps
  autoWeaveKey?: number;       // VK code to weave (default LMB)
  autoWeaveHoldMs?: number;    // Hold time for weave key
  randomTimingMs?: number;     // ± random variation on all delays
  shouldStop?: () => boolean;  // Check if combo should stop (key released)
}

// --- Humanized timing utilities ---

const MIN_FORCED_JITTER = 5;  // Always add at least ±5ms even if user sets 0

/**
 * Gaussian random using Box-Muller transform.
 * Returns a value centered on 0 with standard deviation of 1.
 */
function gaussianRandom(): number {
  let u1 = 0, u2 = 0;
  while (u1 === 0) u1 = Math.random();
  while (u2 === 0) u2 = Math.random();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * Humanized delay: Gaussian distribution centered on baseMs.
 * rangeMs defines the ±range (maps to ~2 standard deviations).
 * Always applies a minimum forced jitter even if rangeMs is 0.
 */
function humanDelay(baseMs: number, rangeMs: number): number {
  const effectiveRange = Math.max(rangeMs, MIN_FORCED_JITTER);
  const sigma = effectiveRange / 2;
  const variation = gaussianRandom() * sigma;
  const maxDeviation = effectiveRange * 1.5;
  const clamped = Math.max(-maxDeviation, Math.min(maxDeviation, variation));
  return Math.max(1, Math.round(baseMs + clamped));
}

/**
 * Small random stagger between "simultaneous" key presses (5-19ms).
 */
function keyStagger(): number {
  return Math.floor(Math.random() * 15) + 5; // 5-19ms
}

/**
 * Fisher-Yates shuffle — randomize array order.
 */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Humanized hold: for holds >150ms, occasionally insert a brief release+re-press
 * on one of the held keys. Real fingers have micro-fluctuations in pressure —
 * perfect sustained holds are a mechanical signature.
 * For short holds (<150ms), just sleeps normally.
 */
async function humanizedHold(keys: number[], holdMs: number, rangeMs: number): Promise<void> {
  const totalHold = humanDelay(holdMs, rangeMs);

  // Only add micro-fluctuations on longer holds with multiple keys
  if (totalHold < 150 || keys.length < 2) {
    await sleep(totalHold);
    return;
  }

  // ~15% chance of a micro-fluctuation during the hold
  if (Math.random() > 0.15) {
    await sleep(totalHold);
    return;
  }

  // Pick a random point in the middle 60% of the hold to fluctuate
  const fluctPoint = Math.floor(totalHold * 0.2 + Math.random() * totalHold * 0.6);
  const fluctKey = keys[Math.floor(Math.random() * keys.length)];
  const releaseMs = 2 + Math.floor(Math.random() * 6); // 2-7ms brief release

  await sleep(fluctPoint);
  sendKeyUp(fluctKey);
  await sleep(releaseMs);
  sendKeyDown(fluctKey);
  await sleep(totalHold - fluctPoint - releaseMs);
}

export function executeCombo(steps: ComboStep[], onDone?: () => void, opts?: ComboOptions): void {
  const repeatWhileHeld = opts?.repeatWhileHeld || false;
  const autoWeave = opts?.autoWeave || false;
  const autoWeaveKey = opts?.autoWeaveKey || 0x01;
  const autoWeaveHoldMs = opts?.autoWeaveHoldMs || 80;
  const rng = opts?.randomTimingMs || 0;
  const shouldStop = opts?.shouldStop || (() => false);

  const runAsync = async () => {
    do {
      for (let i = 0; i < steps.length; i++) {
        if (shouldStop()) { onDone?.(); return; }

        const step = steps[i];
        const stepRng = (step.varianceMs && step.varianceMs > 0) ? step.varianceMs : rng;

        // Press keys with staggered timing (not all at same microsecond)
        const pressOrder = step.keys.length > 1 ? shuffle(step.keys) : step.keys;
        for (let k = 0; k < pressOrder.length; k++) {
          sendKeyDown(pressOrder[k]);
          if (k < pressOrder.length - 1) {
            await sleep(keyStagger());
          }
        }

        // Hold with humanized duration + micro-fluctuations on long holds
        await humanizedHold(step.keys, step.holdMs, stepRng);

        // Release in random order (not always reverse)
        const releaseOrder = step.keys.length > 1 ? shuffle(step.keys) : step.keys;
        for (let k = 0; k < releaseOrder.length; k++) {
          sendKeyUp(releaseOrder[k]);
          if (k < releaseOrder.length - 1) {
            await sleep(keyStagger());
          }
        }

        // Weave between steps
        if (autoWeave && (i < steps.length - 1 || repeatWhileHeld)) {
          await sleep(humanDelay(30, rng));
          sendKeyDown(autoWeaveKey);
          await sleep(humanDelay(autoWeaveHoldMs, rng));
          sendKeyUp(autoWeaveKey);
          await sleep(humanDelay(30, rng));
        }

        // Delay before next step
        if (i < steps.length - 1 || repeatWhileHeld) {
          await sleep(humanDelay(step.delayAfterMs, stepRng));
        }
      }
    } while (repeatWhileHeld && !shouldStop());

    onDone?.();
  };

  runAsync();
}

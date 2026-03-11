/**
 * Script engine: executes automated key rotation scripts.
 * Scripts are toggle-based (press trigger to start, press again to stop).
 * Uses humanized timing from key-sender.ts.
 */
import { sendKeyDown, sendKeyUp } from '../hooks/key-sender';
import { log } from './logger';

export interface Script {
  id: string;
  name: string;
  triggerKey: number;
  keys: number[];
  delayBetweenMs: number;
  holdMs: number;
  targetKey: number;         // default: TAB (0x09)
  retargetEvery: number;     // 0 = never, 1 = every loop, N = every N loops
  targetDelayMs: number;     // wait after targeting
  randomTimingMs: number;
  enabled: boolean;
}

// --- Humanized timing (mirrors key-sender.ts) ---

const MIN_FORCED_JITTER = 5;

function gaussianRandom(): number {
  let u1 = 0, u2 = 0;
  while (u1 === 0) u1 = Math.random();
  while (u2 === 0) u2 = Math.random();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function humanDelay(baseMs: number, rangeMs: number): number {
  const effectiveRange = Math.max(rangeMs, MIN_FORCED_JITTER);
  const sigma = effectiveRange / 2;
  const variation = gaussianRandom() * sigma;
  const maxDeviation = effectiveRange * 1.5;
  const clamped = Math.max(-maxDeviation, Math.min(maxDeviation, variation));
  return Math.max(1, Math.round(baseMs + clamped));
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// --- Script state ---

let scripts: Script[] = [];
const runningScripts = new Map<string, { stop: boolean }>(); // scriptId -> control
let stateCallback: ((running: Record<string, boolean>) => void) | null = null;

export function setScripts(newScripts: Script[]): void {
  scripts = newScripts;
}

export function getScripts(): Script[] {
  return scripts;
}

export function setScriptStateCallback(cb: (running: Record<string, boolean>) => void): void {
  stateCallback = cb;
}

function notifyScriptState(): void {
  if (!stateCallback) return;
  const running: Record<string, boolean> = {};
  for (const [id] of runningScripts) {
    running[id] = true;
  }
  stateCallback(running);
}

export function getRunningState(): Record<string, boolean> {
  const running: Record<string, boolean> = {};
  for (const [id] of runningScripts) {
    running[id] = true;
  }
  return running;
}

/**
 * Check if a key event is a script trigger. If so, toggle the script.
 * Returns true if the key was consumed (should be suppressed).
 */
export function handleScriptTrigger(vkCode: number, isKeyDown: boolean): boolean {
  if (!isKeyDown) return false;

  const script = scripts.find(s => s.enabled && s.triggerKey === vkCode);
  if (!script) return false;

  if (runningScripts.has(script.id)) {
    stopScript(script.id);
  } else {
    startScript(script);
  }
  return true;
}

function startScript(script: Script): void {
  if (runningScripts.has(script.id)) return;

  const control = { stop: false };
  runningScripts.set(script.id, control);
  notifyScriptState();
  log('Script started');

  const runAsync = async () => {
    let loopCount = 0;

    while (!control.stop) {
      loopCount++;

      // Retarget: fire on loop 1, then every N loops (0 = never)
      if (script.retargetEvery > 0 && (loopCount - 1) % script.retargetEvery === 0) {
        sendKeyDown(script.targetKey);
        await sleep(humanDelay(script.holdMs, script.randomTimingMs));
        sendKeyUp(script.targetKey);
        await sleep(humanDelay(script.targetDelayMs, script.randomTimingMs));
        if (control.stop) break;
      }

      // Execute rotation: press each key in sequence
      for (let i = 0; i < script.keys.length; i++) {
        if (control.stop) break;

        const vk = script.keys[i];
        sendKeyDown(vk);
        await sleep(humanDelay(script.holdMs, script.randomTimingMs));
        sendKeyUp(vk);

        // Delay before next key (skip after last key in loop — loop delay handled by retarget or start of next iteration)
        if (i < script.keys.length - 1 || !control.stop) {
          await sleep(humanDelay(script.delayBetweenMs, script.randomTimingMs));
        }
      }
    }

    runningScripts.delete(script.id);
    notifyScriptState();
    log('Script stopped');
  };

  runAsync();
}

function stopScript(scriptId: string): void {
  const control = runningScripts.get(scriptId);
  if (control) {
    control.stop = true;
  }
}

export function stopAllScripts(): void {
  for (const [, control] of runningScripts) {
    control.stop = true;
  }
}

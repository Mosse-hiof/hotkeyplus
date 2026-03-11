/**
 * Core remapping engine. Manages key bindings and decides
 * whether to intercept/remap each key event.
 */
import { sendKey, sendKeyDown, sendKeyUp, sendKeysSequence, executeCombo } from '../hooks/key-sender';
import type { ComboStep } from '../hooks/key-sender';
import { isTextInputActive, getForegroundProcessName, startForegroundMonitor, stopForegroundMonitor } from '../hooks/window-detector';
import { log, logError } from './logger';

export type RemapMode = 'simultaneous' | 'sequence';
export type BindingType = 'remap' | 'combo';

export { ComboStep };

export interface KeyBinding {
  id: string;
  sourceKey: number;
  // Remap fields
  targetKeys: number[];
  mode: RemapMode;
  sequenceDelayMs: number;
  repeatRemap: boolean;
  repeatDelayMs: number;
  // Combo fields
  type: BindingType;
  comboSteps: ComboStep[];
  repeatWhileHeld: boolean;
  toggleMode: boolean;
  chainToComboId: string | null;
  autoWeave: boolean;
  autoWeaveKey: number;
  autoWeaveHoldMs: number;
  randomTimingMs: number;
  // Common
  enabled: boolean;
  label: string;
}

export interface AppProfile {
  id: string;
  name: string;
  processNames: string[];
  bindings: KeyBinding[];
  chatDetection: boolean;
}

export interface EngineState {
  globalEnabled: boolean;
  chatPaused: boolean;
  activeProfile: string | null;
  manualPaused: boolean;
  manualProfileId: string | null;
}

let profiles: AppProfile[] = [];
let state: EngineState = {
  globalEnabled: true,
  chatPaused: false,
  activeProfile: null,
  manualPaused: false,
  manualProfileId: null,
};

// Track which keys are currently held down (for proper key-up handling)
const activeRemaps = new Map<number, number[]>(); // sourceKey -> targetKeys that were sent
// Track running combos so we don't re-trigger
const activeCombos = new Set<number>(); // sourceKeys with combos in progress
// Track combos that should stop repeating (key was released)
const comboStopFlags = new Set<number>(); // sourceKeys that should stop looping
// Track toggle-mode combos (press once to start, press again to stop)
const toggledCombos = new Set<number>(); // sourceKeys in toggle-on state
// Track repeating remaps (key held down, loop presses targets)
const activeRepeatRemaps = new Set<number>(); // sourceKeys with repeat loops running
const repeatStopFlags = new Set<number>(); // signal repeat loop to stop

let chatDetectionTimeout: ReturnType<typeof setTimeout> | null = null;

/** Simple Gaussian random (Box-Muller) for jittering poll intervals. */
function gaussRand(): number {
  let u1 = 0, u2 = 0;
  while (u1 === 0) u1 = Math.random();
  while (u2 === 0) u2 = Math.random();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/** Return a jittered delay centered on baseMs with Gaussian spread. */
function jitteredDelay(baseMs: number, rangeMs: number): number {
  const sigma = rangeMs / 2;
  const variation = gaussRand() * sigma;
  return Math.max(50, Math.round(baseMs + Math.max(-rangeMs * 1.5, Math.min(rangeMs * 1.5, variation))));
}
let foregroundMonitorActive = false;

let stateChangeCallback: ((state: EngineState) => void) | null = null;

export function setStateChangeCallback(cb: (state: EngineState) => void): void {
  stateChangeCallback = cb;
}

function notifyStateChange(): void {
  if (stateChangeCallback) {
    stateChangeCallback({ ...state });
  }
}

function getActiveBindings(): KeyBinding[] {
  if (!state.globalEnabled || state.manualPaused) return [];

  const profile = profiles.find(p => p.id === state.activeProfile);
  if (!profile) {
    const globalProfile = profiles.find(p => p.name === 'Global');
    return globalProfile?.bindings.filter(b => b.enabled) || [];
  }

  return profile.bindings.filter(b => b.enabled);
}

function getActiveProfile(): AppProfile | undefined {
  const profile = profiles.find(p => p.id === state.activeProfile);
  if (profile) return profile;
  return profiles.find(p => p.name === 'Global');
}

/**
 * Normalize old bindings that don't have the new fields.
 * Fast path: skip if binding already has 'type' (modern config).
 */
function normalizeBinding(b: any): KeyBinding {
  if (b.type) return b as KeyBinding;
  return {
    ...b,
    type: 'remap',
    repeatRemap: b.repeatRemap || false,
    repeatDelayMs: b.repeatDelayMs || 50,
    comboSteps: (b.comboSteps || []).map((s: any) => ({
      ...s,
      varianceMs: s.varianceMs || 0,
    })),
    repeatWhileHeld: b.repeatWhileHeld || false,
    toggleMode: b.toggleMode || false,
    chainToComboId: b.chainToComboId || null,
    autoWeave: b.autoWeave || false,
    autoWeaveKey: b.autoWeaveKey || 0x01,
    autoWeaveHoldMs: b.autoWeaveHoldMs || 80,
    randomTimingMs: b.randomTimingMs || 0,
  };
}

/**
 * The main key/mouse event handler. Called by hooks for every input event.
 * Returns true to suppress the original input.
 */
export function handleKeyEvent(
  vkCode: number,
  scanCode: number,
  isKeyDown: boolean,
  isInjected: boolean
): boolean {
  try {
    if (isInjected) return false;
    if (state.chatPaused) return false;

    const bindings = getActiveBindings();
    if (bindings.length === 0) return false;

    const rawBinding = bindings.find(b => b.sourceKey === vkCode);

    // Combo interruption: if any non-trigger key is pressed while combos are running, cancel them
    if (!rawBinding && isKeyDown && activeCombos.size > 0) {
      for (const vk of activeCombos) comboStopFlags.add(vk);
      return false; // Let the interrupting key pass through
    }

    if (!rawBinding) return false;

    const binding = normalizeBinding(rawBinding);

    // --- Combo type ---
    if (binding.type === 'combo') {
      if (isKeyDown) {
        // Toggle mode: press again to stop
        if (binding.toggleMode && activeCombos.has(vkCode)) {
          comboStopFlags.add(vkCode);
          toggledCombos.delete(vkCode);
          return true;
        }

        if (activeCombos.has(vkCode)) return true; // Already running, suppress key

        if (binding.comboSteps.length === 0) return false;

        activeCombos.add(vkCode);
        comboStopFlags.delete(vkCode);
        if (binding.toggleMode) toggledCombos.add(vkCode);

        const comboOpts = {
          repeatWhileHeld: binding.repeatWhileHeld || binding.toggleMode,
          autoWeave: binding.autoWeave,
          autoWeaveKey: binding.autoWeaveKey || 0x01,
          autoWeaveHoldMs: binding.autoWeaveHoldMs || 80,
          randomTimingMs: binding.randomTimingMs || 0,
          shouldStop: () => comboStopFlags.has(vkCode),
        };

        const onComboDone = () => {
          activeCombos.delete(vkCode);
          comboStopFlags.delete(vkCode);
          toggledCombos.delete(vkCode);

          // Combo chaining: auto-start next combo if configured
          if (binding.chainToComboId) {
            const bindings = getActiveBindings();
            const nextBinding = bindings.find(b => b.id === binding.chainToComboId && b.type === 'combo');
            if (nextBinding && nextBinding.comboSteps.length > 0) {
              const nextNorm = normalizeBinding(nextBinding);
              activeCombos.add(nextNorm.sourceKey);
              comboStopFlags.delete(nextNorm.sourceKey);
              if (nextNorm.toggleMode) toggledCombos.add(nextNorm.sourceKey);

              const nextOpts = {
                repeatWhileHeld: nextNorm.repeatWhileHeld || nextNorm.toggleMode,
                autoWeave: nextNorm.autoWeave,
                autoWeaveKey: nextNorm.autoWeaveKey || 0x01,
                autoWeaveHoldMs: nextNorm.autoWeaveHoldMs || 80,
                randomTimingMs: nextNorm.randomTimingMs || 0,
                shouldStop: () => comboStopFlags.has(nextNorm.sourceKey),
              };

              executeCombo(nextNorm.comboSteps, () => {
                activeCombos.delete(nextNorm.sourceKey);
                comboStopFlags.delete(nextNorm.sourceKey);
                toggledCombos.delete(nextNorm.sourceKey);
              }, nextOpts);
            }
          }
        };

        executeCombo(binding.comboSteps, onComboDone, comboOpts);

        return true; // Suppress the trigger key
      } else {
        // Key up for combo trigger
        if (activeCombos.has(vkCode)) {
          // Toggle mode: key-up does NOT stop the combo
          if (toggledCombos.has(vkCode)) return true;
          comboStopFlags.add(vkCode); // Signal repeat loop to stop
          return true;
        }
        return false;
      }
    }

    // --- Remap type ---
    if (isKeyDown) {
      if (activeRemaps.has(vkCode) || activeRepeatRemaps.has(vkCode)) return true;

      // Repeat-remap mode: press/release in a loop while held
      if (binding.repeatRemap) {
        activeRepeatRemaps.add(vkCode);
        repeatStopFlags.delete(vkCode);

        const runRepeat = async () => {
          const delay = Math.max(10, binding.repeatDelayMs || 50);
          while (!repeatStopFlags.has(vkCode)) {
            // Fire all target keys (down then up)
            if (binding.targetKeys.length === 1) {
              sendKeyDown(binding.targetKeys[0]);
              sendKeyUp(binding.targetKeys[0]);
            } else if (binding.mode === 'simultaneous') {
              for (const vk of binding.targetKeys) sendKeyDown(vk);
              for (const vk of [...binding.targetKeys].reverse()) sendKeyUp(vk);
            } else {
              sendKeysSequence(binding.targetKeys, binding.sequenceDelayMs);
            }
            await new Promise(r => setTimeout(r, delay));
          }
          activeRepeatRemaps.delete(vkCode);
          repeatStopFlags.delete(vkCode);
        };
        runRepeat();
        return true;
      }

      // Standard remap: hold targets while source is held
      if (binding.targetKeys.length === 1) {
        sendKeyDown(binding.targetKeys[0]);
      } else if (binding.mode === 'simultaneous') {
        for (const vk of binding.targetKeys) {
          sendKeyDown(vk);
        }
      } else {
        sendKeysSequence(binding.targetKeys, binding.sequenceDelayMs);
      }

      activeRemaps.set(vkCode, binding.targetKeys);
      return true;

    } else {
      // Key up: stop repeat loop if running
      if (activeRepeatRemaps.has(vkCode)) {
        repeatStopFlags.add(vkCode);
        return true;
      }

      const targets = activeRemaps.get(vkCode);
      if (targets) {
        if (binding.targetKeys.length === 1 || binding.mode === 'simultaneous') {
          for (const vk of [...targets].reverse()) {
            sendKeyUp(vk);
          }
        }
        activeRemaps.delete(vkCode);
        return true;
      }
    }

    return false;
  } catch (err) {
    logError('handleKeyEvent error:', err);
    return false;
  }
}

/**
 * Start chat detection with randomized polling interval.
 * Uses recursive setTimeout with Gaussian jitter (80-150ms) instead of fixed setInterval.
 */
export function startChatDetection(): void {
  if (chatDetectionTimeout) return;

  function scheduleChatCheck() {
    chatDetectionTimeout = setTimeout(() => {
      const profile = getActiveProfile();
      if (!profile?.chatDetection || profile.processNames.length === 0) {
        if (state.chatPaused) {
          state.chatPaused = false;
          notifyStateChange();
        }
      } else {
        const textActive = isTextInputActive();
        if (textActive !== state.chatPaused) {
          state.chatPaused = textActive;
          notifyStateChange();
          log(textActive ? 'Input focus detected - paused' : 'Input focus lost - resumed');
        }
      }
      scheduleChatCheck();
    }, jitteredDelay(100, 30));
  }

  scheduleChatCheck();
}

/**
 * Handle a foreground window change. Determines which profile should be active
 * based on the process name. Called by WinEventHook (event-driven, not polling).
 */
function handleForegroundChange(processName: string): void {
  const matchedProfile = profiles.find(p =>
    p.processNames.some(pn => pn.toLowerCase() === processName.toLowerCase())
  );

  let newActiveId: string | null;
  if (matchedProfile) {
    newActiveId = matchedProfile.id;
  } else if (state.manualProfileId) {
    newActiveId = state.manualProfileId;
  } else {
    newActiveId = profiles.find(p => p.name === 'Global')?.id || null;
  }

  if (newActiveId !== state.activeProfile) {
    state.activeProfile = newActiveId;
    state.chatPaused = false; // Clear chat pause when switching profiles
    notifyStateChange();
    log(`Profile changed`);
  }
}

/**
 * Start auto profile detection using WinEventHook.
 * Reacts to foreground window changes instead of polling.
 */
export function startProfileDetection(): void {
  if (foregroundMonitorActive) return;

  // Set initial active profile immediately
  const globalId = profiles.find(p => p.name === 'Global')?.id || null;
  if (state.activeProfile === null) {
    state.activeProfile = globalId;
    notifyStateChange();
  }

  // Do one initial check for the current foreground window
  const currentProcess = getForegroundProcessName();
  if (currentProcess) {
    handleForegroundChange(currentProcess);
  }

  // Install WinEventHook — fires only when foreground window actually changes
  const success = startForegroundMonitor(handleForegroundChange);
  foregroundMonitorActive = success;

  if (success) {
    log('Profile detection started');
  } else {
    logError('Failed to start foreground monitor');
  }
}

export function stopDetection(): void {
  if (chatDetectionTimeout) {
    clearTimeout(chatDetectionTimeout);
    chatDetectionTimeout = null;
  }
  if (foregroundMonitorActive) {
    stopForegroundMonitor();
    foregroundMonitorActive = false;
  }
}

// --- State management ---

export function setProfiles(newProfiles: AppProfile[]): void {
  profiles = newProfiles;
}

export function getProfiles(): AppProfile[] {
  return profiles;
}

export function getState(): EngineState {
  return { ...state };
}

export function setGlobalEnabled(enabled: boolean): void {
  state.globalEnabled = enabled;
  if (!enabled) {
    for (const [sourceKey, targets] of activeRemaps) {
      for (const vk of targets) {
        sendKeyUp(vk);
      }
    }
    activeRemaps.clear();
    // Signal all repeat remaps to stop
    for (const vk of activeRepeatRemaps) repeatStopFlags.add(vk);
    // Signal all combos to stop, then clear
    for (const vk of activeCombos) comboStopFlags.add(vk);
    activeCombos.clear();
    toggledCombos.clear();
  }
  notifyStateChange();
}

export function setManualPaused(paused: boolean): void {
  state.manualPaused = paused;
  if (paused) {
    for (const [sourceKey, targets] of activeRemaps) {
      for (const vk of targets) {
        sendKeyUp(vk);
      }
    }
    activeRemaps.clear();
    for (const vk of activeRepeatRemaps) repeatStopFlags.add(vk);
    for (const vk of activeCombos) comboStopFlags.add(vk);
    activeCombos.clear();
    toggledCombos.clear();
  }
  notifyStateChange();
}

export function setActiveProfile(profileId: string | null): void {
  state.activeProfile = profileId;
  state.manualProfileId = profileId;
  notifyStateChange();
  log('Profile set manually');
}

export type RemapMode = 'simultaneous' | 'sequence';
export type BindingType = 'remap' | 'combo';

export interface Script {
  id: string;
  name: string;
  triggerKey: number;          // Toggle key (press to start/stop)
  keys: number[];              // VK codes to press in order
  delayBetweenMs: number;      // Delay between each key press (GCD)
  holdMs: number;              // How long to hold each key
  targetKey: number;           // Targeting key (default: TAB = 0x09)
  retargetEvery: number;       // 0 = never, 1 = every loop, N = every N loops
  targetDelayMs: number;       // Wait after pressing target key (for move-to-target)
  randomTimingMs: number;      // ± random variation on all delays
  enabled: boolean;
}

export interface ComboStep {
  keys: number[];        // VK codes to press simultaneously
  holdMs: number;        // How long to hold (ms)
  delayAfterMs: number;  // Delay after releasing before next step (ms)
  varianceMs: number;    // Per-step ± random variance (0 = use global)
}

export interface KeyBinding {
  id: string;
  sourceKey: number;
  // Remap fields
  targetKeys: number[];
  mode: RemapMode;
  sequenceDelayMs: number;
  repeatRemap: boolean;        // Repeat target keys while source is held
  repeatDelayMs: number;       // Delay between repeats (ms)
  // Combo fields
  type: BindingType;
  comboSteps: ComboStep[];
  repeatWhileHeld: boolean;    // Loop combo while trigger key is held
  toggleMode: boolean;         // Toggle mode: press once to start, press again to stop
  chainToComboId: string | null; // ID of combo to auto-start when this one finishes
  autoWeave: boolean;          // Insert a key press between combo steps
  autoWeaveKey: number;        // VK code to weave (default: LMB = 0x01)
  autoWeaveHoldMs: number;     // How long to hold the weave key (ms)
  randomTimingMs: number;      // Random ± variation on delays (ms), 0 = disabled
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
  manualProfileId: string | null; // User's manual override, null = auto mode
}

export interface HotkeyAPI {
  // Window controls
  minimizeWindow: () => Promise<void>;
  closeWindow: () => Promise<void>;
  maximizeWindow: () => Promise<void>;

  getProfiles: () => Promise<AppProfile[]>;
  saveProfiles: (profiles: AppProfile[]) => Promise<boolean>;
  getState: () => Promise<EngineState>;
  setGlobalEnabled: (enabled: boolean) => Promise<boolean>;
  setManualPaused: (paused: boolean) => Promise<boolean>;
  setActiveProfile: (id: string | null) => Promise<boolean>;
  getSettings: () => Promise<any>;
  saveSettings: (settings: any) => Promise<boolean>;
  onStateChange: (callback: (state: EngineState) => void) => () => void;
  startKeyCapture: () => Promise<boolean>;
  stopKeyCapture: () => Promise<boolean>;
  onKeyCaptured: (callback: (vkCode: number) => void) => () => void;
  browseProcess: () => Promise<string | null>;
  exportProfiles: () => Promise<boolean>;
  importProfiles: () => Promise<AppProfile[] | null>;
  openLogFile: () => Promise<boolean>;
  isAdmin: () => Promise<boolean>;
  testCombo: (binding: KeyBinding) => Promise<boolean>;
  // Scripts
  getScripts: () => Promise<Script[]>;
  saveScripts: (scripts: Script[]) => Promise<boolean>;
  onScriptStateChange: (callback: (running: Record<string, boolean>) => void) => () => void;
}

declare global {
  interface Window {
    hotkeyAPI: HotkeyAPI;
  }
}

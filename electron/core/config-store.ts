/**
 * Persistent storage for profiles and settings.
 * Saves to a JSON file in the app's user data directory.
 */
import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { AppProfile } from './remap-engine';
import type { Script } from './script-engine';
import { log, logError } from './logger';

interface AppConfig {
  profiles: AppProfile[];
  scripts: Script[];
  settings: {
    toggleHotkey: number; // VK code for the pause/resume hotkey
    startMinimized: boolean;
    startWithWindows: boolean;
    fileLogging: boolean;
  };
}

const DEFAULT_CONFIG: AppConfig = {
  profiles: [
    {
      id: 'global',
      name: 'Global',
      processNames: [],
      bindings: [],
      chatDetection: false,
    },
  ],
  scripts: [],
  settings: {
    toggleHotkey: 0x7B, // F12
    startMinimized: false,
    startWithWindows: false,
    fileLogging: false,
  },
};

let configPath: string = '';
let currentConfig: AppConfig = { ...DEFAULT_CONFIG };

export function initConfigStore(): void {
  const userDataPath = app.getPath('userData');
  configPath = path.join(userDataPath, 'config.json');
  loadConfig();
}

function loadConfig(): void {
  try {
    if (fs.existsSync(configPath)) {
      const data = fs.readFileSync(configPath, 'utf-8');
      const parsed = JSON.parse(data) as AppConfig;
      currentConfig = { ...DEFAULT_CONFIG, ...parsed };
      log('Config loaded from', configPath);
    } else {
      log('No config file found, using defaults');
      saveConfig();
    }
  } catch (err) {
    logError('Failed to load config:', err);
    currentConfig = { ...DEFAULT_CONFIG };
  }
}

export function saveConfig(): void {
  try {
    const dir = path.dirname(configPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(configPath, JSON.stringify(currentConfig, null, 2), 'utf-8');
  } catch (err) {
    logError('Failed to save config:', err);
  }
}

export function getConfig(): AppConfig {
  return currentConfig;
}

export function updateProfiles(profiles: AppProfile[]): void {
  currentConfig.profiles = profiles;
  saveConfig();
}

export function updateScripts(scripts: Script[]): void {
  currentConfig.scripts = scripts;
  saveConfig();
}

export function updateSettings(settings: Partial<AppConfig['settings']>): void {
  currentConfig.settings = { ...currentConfig.settings, ...settings };
  saveConfig();
}

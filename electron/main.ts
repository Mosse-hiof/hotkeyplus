import { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog, shell } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { installHook, uninstallHook } from './hooks/keyboard-hook';
import { installMouseHook, uninstallMouseHook } from './hooks/mouse-hook';
import {
  handleKeyEvent,
  setProfiles,
  getState,
  setGlobalEnabled,
  setManualPaused,
  setActiveProfile,
  setStateChangeCallback,
  startChatDetection,
  startProfileDetection,
  stopDetection,
  AppProfile,
} from './core/remap-engine';
import { initConfigStore, getConfig, updateProfiles, updateScripts, updateSettings } from './core/config-store';
import { initLogger, setFileLogging, log, logError, getLogPath } from './core/logger';
import {
  setScripts,
  getRunningState,
  handleScriptTrigger,
  setScriptStateCallback,
  stopAllScripts,
} from './core/script-engine';
import type { Script } from './core/script-engine';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isKeyCapturing = false;
let isQuitting = false;
let keyCaptureTimeout: ReturnType<typeof setTimeout> | null = null;
const KEY_CAPTURE_TIMEOUT_MS = 10000; // Auto-stop capture after 10s

function checkIsAdmin(): boolean {
  try {
    const koffi = require('koffi');
    const shell32 = koffi.load('shell32.dll');
    const IsUserAnAdmin = shell32.func('bool IsUserAnAdmin()');
    return IsUserAnAdmin();
  } catch {
    return false;
  }
}

const isRunningAsAdmin = checkIsAdmin();

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 650,
    minWidth: 700,
    minHeight: 500,
    title: '',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    frame: false,
    backgroundColor: '#1a1a2e',
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist-renderer', 'index.html'));
  }

  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });
}

function createTray(): void {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    buf[i * 4] = 99;
    buf[i * 4 + 1] = 102;
    buf[i * 4 + 2] = 241;
    buf[i * 4 + 3] = 255;
  }
  const trayIcon = nativeImage.createFromBuffer(buf, { width: size, height: size });
  tray = new Tray(trayIcon);

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Open',
      click: () => mainWindow?.show(),
    },
    {
      label: 'Toggle',
      type: 'checkbox',
      checked: true,
      click: (menuItem) => {
        setGlobalEnabled(menuItem.checked);
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray!.setToolTip('Input Service');
  tray!.setContextMenu(contextMenu);
  tray!.on('double-click', () => mainWindow?.show());
}

function setupIPC(): void {
  // Window controls
  ipcMain.handle('window-minimize', () => {
    mainWindow?.minimize();
  });
  ipcMain.handle('window-maximize', () => {
    if (mainWindow?.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow?.maximize();
    }
  });
  ipcMain.handle('window-close', () => {
    mainWindow?.hide(); // Hide to tray instead of quitting
  });

  ipcMain.handle('get-profiles', () => getConfig().profiles);

  ipcMain.handle('save-profiles', (_, profiles: AppProfile[]) => {
    updateProfiles(profiles);
    setProfiles(profiles);
    return true;
  });

  ipcMain.handle('get-state', () => getState());

  ipcMain.handle('is-admin', () => isRunningAsAdmin);

  ipcMain.handle('set-global-enabled', (_, enabled: boolean) => {
    setGlobalEnabled(enabled);
    return true;
  });

  ipcMain.handle('set-manual-paused', (_, paused: boolean) => {
    setManualPaused(paused);
    return true;
  });

  ipcMain.handle('set-active-profile', (_, id: string | null) => {
    setActiveProfile(id);
    return true;
  });

  ipcMain.handle('get-settings', () => getConfig().settings);

  ipcMain.handle('save-settings', (_, settings: any) => {
    updateSettings(settings);
    setFileLogging(!!settings.fileLogging);
    return true;
  });

  ipcMain.handle('start-key-capture', () => {
    isKeyCapturing = true;
    log('Key capture started');
    // Safety timeout: auto-stop capture after 10s to prevent stuck state
    if (keyCaptureTimeout) clearTimeout(keyCaptureTimeout);
    keyCaptureTimeout = setTimeout(() => {
      if (isKeyCapturing) {
        isKeyCapturing = false;
        log('Key capture auto-stopped (timeout)');
      }
    }, KEY_CAPTURE_TIMEOUT_MS);
    return true;
  });

  ipcMain.handle('stop-key-capture', () => {
    isKeyCapturing = false;
    if (keyCaptureTimeout) {
      clearTimeout(keyCaptureTimeout);
      keyCaptureTimeout = null;
    }
    log('Key capture stopped');
    return true;
  });

  // Browse for process .exe
  ipcMain.handle('browse-process', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Game Executable',
      filters: [{ name: 'Executables', extensions: ['exe'] }],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    // Return just the filename (e.g. "BlackDesert64.exe")
    const fullPath = result.filePaths[0];
    return fullPath.split(/[/\\]/).pop() || fullPath;
  });

  // Open log file
  ipcMain.handle('open-log-file', () => {
    const logFile = getLogPath();
    if (logFile) shell.openPath(logFile);
    return true;
  });

  // Test combo — run a combo once for validation
  ipcMain.handle('test-combo', (_, binding: any) => {
    const { executeCombo } = require('./hooks/key-sender');
    const steps = (binding.comboSteps || []).map((s: any) => ({
      keys: s.keys || [],
      holdMs: s.holdMs || 100,
      delayAfterMs: s.delayAfterMs || 50,
      varianceMs: s.varianceMs || 0,
    }));
    if (steps.length === 0) return false;
    log(`Test sequence: ${steps.length} steps`);
    executeCombo(steps, () => {
      log('Test sequence finished');
    }, {
      autoWeave: binding.autoWeave || false,
      autoWeaveKey: binding.autoWeaveKey || 0x01,
      autoWeaveHoldMs: binding.autoWeaveHoldMs || 80,
      randomTimingMs: binding.randomTimingMs || 0,
    });
    return true;
  });

  // Scripts
  ipcMain.handle('get-scripts', () => getConfig().scripts || []);

  ipcMain.handle('save-scripts', (_, scripts: Script[]) => {
    updateScripts(scripts);
    setScripts(scripts);
    return true;
  });

  // Import/Export profiles
  ipcMain.handle('export-profiles', async () => {
    if (!mainWindow) return false;
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Profiles',
      defaultPath: 'profiles.json',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return false;
    const profiles = getConfig().profiles;
    fs.writeFileSync(result.filePath, JSON.stringify(profiles, null, 2), 'utf-8');
    return true;
  });

  ipcMain.handle('import-profiles', async () => {
    if (!mainWindow) return null;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import Profiles',
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    try {
      const data = fs.readFileSync(result.filePaths[0], 'utf-8');
      const imported = JSON.parse(data) as AppProfile[];
      if (!Array.isArray(imported)) return null;
      // Merge: add imported profiles, skip duplicates by id
      const existing = getConfig().profiles;
      const existingIds = new Set(existing.map(p => p.id));
      const newProfiles = [...existing];
      for (const p of imported) {
        if (!existingIds.has(p.id)) {
          newProfiles.push(p);
        } else {
          // Update existing profile with imported data
          const idx = newProfiles.findIndex(ep => ep.id === p.id);
          if (idx >= 0) newProfiles[idx] = p;
        }
      }
      updateProfiles(newProfiles);
      setProfiles(newProfiles);
      return newProfiles;
    } catch {
      return null;
    }
  });
}

function startEngine(): void {
  const config = getConfig();
  setProfiles(config.profiles);
  setScripts(config.scripts || []);

  setStateChangeCallback((state) => {
    mainWindow?.webContents.send('state-changed', state);
  });

  setScriptStateCallback((running) => {
    mainWindow?.webContents.send('script-state-changed', running);
  });

  const success = installHook((vkCode, scanCode, isKeyDown, isInjected) => {
    try {
      if (isKeyCapturing && isKeyDown) {
        mainWindow?.webContents.send('key-captured', vkCode);
        return true;
      }

      // Global toggle hotkey — check on key-down only
      if (isKeyDown && !isInjected) {
        const toggleKey = getConfig().settings.toggleHotkey;
        if (toggleKey && vkCode === toggleKey) {
          const currentState = getState();
          setGlobalEnabled(!currentState.globalEnabled);
          log(`Toggle: ${!currentState.globalEnabled ? 'on' : 'off'}`);
          return true; // Suppress the toggle key itself
        }
      }

      // Script triggers — check before remap engine
      if (!isInjected && handleScriptTrigger(vkCode, isKeyDown)) {
        return true;
      }

      return handleKeyEvent(vkCode, scanCode, isKeyDown, isInjected);
    } catch (err) {
      logError('Hook callback error in main:', err);
      // On error, never suppress keys — let them pass through
      return false;
    }
  });

  // Install mouse hook — feeds into the same handler
  const mouseSuccess = installMouseHook((vkCode, isDown, isInjected) => {
    try {
      if (isKeyCapturing && isDown) {
        mainWindow?.webContents.send('key-captured', vkCode);
        return true;
      }
      return handleKeyEvent(vkCode, 0, isDown, isInjected);
    } catch (err) {
      logError('Mouse hook callback error in main:', err);
      return false;
    }
  });

  if (success) {
    startChatDetection();
    startProfileDetection();
    log(`Engine started (kb: OK, ms: ${mouseSuccess ? 'OK' : 'FAIL'})`);
  } else {
    logError('Failed to start engine - keyboard hook installation failed');
  }
}

// Reduce process footprint — no GPU needed for a settings UI
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('in-process-gpu');

app.whenReady().then(() => {
  initLogger();
  initConfigStore();
  // Enable file logging only if user opted in
  const config = getConfig();
  if (config.settings.fileLogging) {
    setFileLogging(true);
  }
  createWindow();
  createTray();
  setupIPC();
  startEngine();
});

app.on('window-all-closed', () => {});

app.on('before-quit', () => {
  isQuitting = true;
  stopAllScripts();
  stopDetection();
  uninstallHook();
  uninstallMouseHook();
});

app.on('activate', () => {
  if (!mainWindow) createWindow();
});

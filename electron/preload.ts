import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('hotkeyAPI', {
  // Window controls
  minimizeWindow: () => ipcRenderer.invoke('window-minimize'),
  closeWindow: () => ipcRenderer.invoke('window-close'),
  maximizeWindow: () => ipcRenderer.invoke('window-maximize'),

  // Profiles
  getProfiles: () => ipcRenderer.invoke('get-profiles'),
  saveProfiles: (profiles: any[]) => ipcRenderer.invoke('save-profiles', profiles),

  // Engine state
  getState: () => ipcRenderer.invoke('get-state'),
  setGlobalEnabled: (enabled: boolean) => ipcRenderer.invoke('set-global-enabled', enabled),
  setManualPaused: (paused: boolean) => ipcRenderer.invoke('set-manual-paused', paused),
  setActiveProfile: (id: string | null) => ipcRenderer.invoke('set-active-profile', id),

  // Settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings: any) => ipcRenderer.invoke('save-settings', settings),

  // State change listener
  onStateChange: (callback: (state: any) => void) => {
    const handler = (_event: any, state: any) => callback(state);
    ipcRenderer.on('state-changed', handler);
    return () => ipcRenderer.removeListener('state-changed', handler);
  },

  // Key capture mode
  startKeyCapture: () => ipcRenderer.invoke('start-key-capture'),
  stopKeyCapture: () => ipcRenderer.invoke('stop-key-capture'),
  onKeyCaptured: (callback: (vkCode: number) => void) => {
    const handler = (_event: any, vkCode: number) => callback(vkCode);
    ipcRenderer.on('key-captured', handler);
    return () => ipcRenderer.removeListener('key-captured', handler);
  },

  // Process browser
  browseProcess: () => ipcRenderer.invoke('browse-process'),

  // Import/Export
  exportProfiles: () => ipcRenderer.invoke('export-profiles'),
  importProfiles: () => ipcRenderer.invoke('import-profiles'),

  // Debugging
  openLogFile: () => ipcRenderer.invoke('open-log-file'),

  // Admin check
  isAdmin: () => ipcRenderer.invoke('is-admin'),

  // Test combo
  testCombo: (binding: any) => ipcRenderer.invoke('test-combo', binding),

  // Scripts
  getScripts: () => ipcRenderer.invoke('get-scripts'),
  saveScripts: (scripts: any[]) => ipcRenderer.invoke('save-scripts', scripts),
  onScriptStateChange: (callback: (running: Record<string, boolean>) => void) => {
    const handler = (_event: any, running: Record<string, boolean>) => callback(running);
    ipcRenderer.on('script-state-changed', handler);
    return () => ipcRenderer.removeListener('script-state-changed', handler);
  },
});

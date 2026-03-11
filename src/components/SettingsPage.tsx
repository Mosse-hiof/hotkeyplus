import React, { useState, useEffect } from 'react';
import { getKeyName } from '../vk-names';
import KeyCaptureButton from './KeyCaptureButton';

export default function SettingsPage() {
  const [settings, setSettings] = useState({
    toggleHotkey: 0x7B, // F12
    startMinimized: false,
    startWithWindows: false,
    fileLogging: false,
  });

  useEffect(() => {
    window.hotkeyAPI.getSettings().then(setSettings);
  }, []);

  const updateSetting = (key: string, value: any) => {
    const updated = { ...settings, [key]: value };
    setSettings(updated);
    window.hotkeyAPI.saveSettings(updated);
  };

  return (
    <div>
      <h1 className="page-title" style={{ marginBottom: 24 }}>Settings</h1>

      <div className="settings-group">
        <div className="settings-group-title">General</div>

        <div className="settings-row">
          <div>
            <div className="settings-label">Pause/Resume Hotkey</div>
            <div className="settings-desc">Press this key to toggle all remaps on/off</div>
          </div>
          <KeyCaptureButton
            value={settings.toggleHotkey}
            onChange={(vk) => updateSetting('toggleHotkey', vk)}
          />
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-label">Start minimized to tray</div>
            <div className="settings-desc">App starts hidden in the system tray</div>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.startMinimized}
              onChange={(e) => updateSetting('startMinimized', e.target.checked)}
            />
            <span className="toggle-slider" />
          </label>
        </div>

      </div>

      <div className="settings-group">
        <div className="settings-group-title">Profiles</div>

        <div className="settings-row">
          <div>
            <div className="settings-label">Export Profiles</div>
            <div className="settings-desc">Save all profiles to a JSON file</div>
          </div>
          <button className="btn" onClick={() => window.hotkeyAPI.exportProfiles()}>Export</button>
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-label">Import Profiles</div>
            <div className="settings-desc">Load profiles from a JSON file (merges with existing)</div>
          </div>
          <button className="btn" onClick={async () => {
            const result = await window.hotkeyAPI.importProfiles();
            if (result) {
              alert('Profiles imported successfully! Restart or switch pages to see changes.');
            }
          }}>Import</button>
        </div>
      </div>

      <div className="settings-group">
        <div className="settings-group-title">Debugging</div>

        <div className="settings-row">
          <div>
            <div className="settings-label">File Logging</div>
            <div className="settings-desc">Write logs to disk (off by default for privacy)</div>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={settings.fileLogging}
              onChange={(e) => updateSetting('fileLogging', e.target.checked)}
            />
            <span className="toggle-slider" />
          </label>
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-label">View Log File</div>
            <div className="settings-desc">Open the log file (only available when file logging is on)</div>
          </div>
          <button
            className="btn"
            disabled={!settings.fileLogging}
            onClick={() => window.hotkeyAPI.openLogFile()}
          >Open Log</button>
        </div>
      </div>

      <div className="settings-group">
        <div className="settings-group-title">About</div>
        <div className="settings-row">
          <div>
            <div className="settings-label">v1.0.0</div>
            <div className="settings-desc">Input configuration utility</div>
          </div>
        </div>
      </div>
    </div>
  );
}

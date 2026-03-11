import React, { useState, useEffect, useCallback } from 'react';
import { AppProfile, EngineState, KeyBinding } from './types';
import TitleBar from './components/TitleBar';
import Sidebar from './components/Sidebar';
import BindingsPage from './components/BindingsPage';
import ProfilesPage from './components/ProfilesPage';
import SettingsPage from './components/SettingsPage';
import ScriptsPage from './components/ScriptsPage';

type Page = 'remaps' | 'combos' | 'scripts' | 'profiles' | 'settings';

export default function App() {
  const [page, setPage] = useState<Page>('remaps');
  const [profiles, setProfiles] = useState<AppProfile[]>([]);
  const [state, setState] = useState<EngineState>({
    globalEnabled: true,
    chatPaused: false,
    activeProfile: null,
    manualPaused: false,
    manualProfileId: null,
  });
  const [selectedProfileId, setSelectedProfileId] = useState<string>('global');
  const [isAdmin, setIsAdmin] = useState(true); // assume true until checked

  // Load initial data
  useEffect(() => {
    async function load() {
      try {
        const p = await window.hotkeyAPI.getProfiles();
        setProfiles(p);
        if (p.length > 0) setSelectedProfileId(p[0].id);

        const s = await window.hotkeyAPI.getState();
        setState(s);

        const admin = await window.hotkeyAPI.isAdmin();
        setIsAdmin(admin);
      } catch (err) {
        console.error('Failed to load:', err);
      }
    }
    load();
  }, []);

  // Listen for state changes from main process
  useEffect(() => {
    const unsub = window.hotkeyAPI.onStateChange((newState) => {
      setState(newState);
    });
    return unsub;
  }, []);

  const saveProfiles = useCallback(async (updated: AppProfile[]) => {
    setProfiles(updated);
    await window.hotkeyAPI.saveProfiles(updated);
  }, []);

  const selectedProfile = profiles.find(p => p.id === selectedProfileId) || profiles[0];

  const getStatusText = () => {
    if (!state.globalEnabled) return { text: 'Disabled', status: 'disabled' as const };
    if (state.manualPaused) return { text: 'Paused', status: 'paused' as const };
    if (state.chatPaused) return { text: 'Chat detected - paused', status: 'paused' as const };
    return { text: 'Active', status: 'active' as const };
  };

  const statusInfo = getStatusText();

  return (
    <div className="app">
      <TitleBar />
      <div className="app-layout">
        <Sidebar
          page={page}
          onPageChange={setPage}
          profiles={profiles}
          selectedProfileId={selectedProfileId}
          onSelectProfile={setSelectedProfileId}
          state={state}
          onSaveProfiles={saveProfiles}
        />
        <div className="main-content">
          {/* Status Bar */}
          <div className="status-bar">
            <div className={`status-indicator ${statusInfo.status}`} />
            <span className="status-text">
              <strong>{statusInfo.text}</strong>
              {' \u2014 '}
              <span style={{ color: 'var(--text-muted)' }}>
                Engine: {profiles.find(p => p.id === state.activeProfile)?.name || 'Global'}
              </span>
              {selectedProfile && state.activeProfile !== selectedProfileId && (
                <span style={{ color: 'var(--accent)', marginLeft: 8, fontSize: 12 }}>
                  Editing: {selectedProfile.name}
                </span>
              )}
            </span>
            <div className="status-spacer" />
            <label className="toggle">
              <input
                type="checkbox"
                checked={state.globalEnabled}
                onChange={(e) => window.hotkeyAPI.setGlobalEnabled(e.target.checked)}
              />
              <span className="toggle-slider" />
            </label>
          </div>

          {!isAdmin && (
            <div style={{
              background: '#78350f',
              color: '#fbbf24',
              padding: '6px 12px',
              fontSize: 12,
              borderRadius: 4,
              marginBottom: 8,
            }}>
              Not running as Administrator — remaps will not work in elevated games (BDO, Aion 2). Restart as admin.
            </div>
          )}

          {page === 'remaps' && selectedProfile && (
            <BindingsPage
              profile={selectedProfile}
              profiles={profiles}
              onSave={saveProfiles}
              bindingType="remap"
            />
          )}
          {page === 'combos' && selectedProfile && (
            <BindingsPage
              profile={selectedProfile}
              profiles={profiles}
              onSave={saveProfiles}
              bindingType="combo"
            />
          )}
          {page === 'scripts' && <ScriptsPage />}
          {page === 'profiles' && (
            <ProfilesPage
              profiles={profiles}
              selectedProfileId={selectedProfileId}
              onSave={saveProfiles}
              onSelectProfile={setSelectedProfileId}
            />
          )}
          {page === 'settings' && <SettingsPage />}
        </div>
      </div>
    </div>
  );
}

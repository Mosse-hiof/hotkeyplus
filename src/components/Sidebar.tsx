import React from 'react';
import { AppProfile, EngineState } from '../types';

interface Props {
  page: string;
  onPageChange: (page: any) => void;
  profiles: AppProfile[];
  selectedProfileId: string;
  onSelectProfile: (id: string) => void;
  state: EngineState;
  onSaveProfiles: (profiles: AppProfile[]) => void;
}

export default function Sidebar({ page, onPageChange, profiles, selectedProfileId, onSelectProfile, state, onSaveProfiles }: Props) {
  const handleActivateProfile = (profileId: string) => {
    if (state.activeProfile === profileId) {
      // Deactivate: clear manual override, fall back to Global
      const globalId = profiles.find(p => p.name === 'Global')?.id || null;
      window.hotkeyAPI.setActiveProfile(profileId === globalId ? null : globalId);
    } else {
      // Activate this profile
      window.hotkeyAPI.setActiveProfile(profileId);
    }
  };

  const handleToggleChatDetection = (profileId: string) => {
    const updated = profiles.map(p =>
      p.id === profileId ? { ...p, chatDetection: !p.chatDetection } : p
    );
    onSaveProfiles(updated);
  };

  return (
    <div className="sidebar">
      <div className="sidebar-section">Navigation</div>
      <div
        className={`sidebar-item ${page === 'remaps' ? 'active' : ''}`}
        onClick={() => onPageChange('remaps')}
      >
        <span className="icon">{'\u2328'}</span>
        Remaps
      </div>
      <div
        className={`sidebar-item ${page === 'combos' ? 'active' : ''}`}
        onClick={() => onPageChange('combos')}
      >
        <span className="icon">{'\u26A1'}</span>
        Combos
      </div>
      <div
        className={`sidebar-item ${page === 'scripts' ? 'active' : ''}`}
        onClick={() => onPageChange('scripts')}
      >
        <span className="icon">{'\u{1F4DC}'}</span>
        Scripts
      </div>
      <div
        className={`sidebar-item ${page === 'profiles' ? 'active' : ''}`}
        onClick={() => onPageChange('profiles')}
      >
        <span className="icon">{'\u2699'}</span>
        Profiles
      </div>
      <div
        className={`sidebar-item ${page === 'settings' ? 'active' : ''}`}
        onClick={() => onPageChange('settings')}
      >
        <span className="icon">{'\u2699'}</span>
        Settings
      </div>

      <div className="sidebar-section" style={{ marginTop: 20 }}>Profiles</div>
      {profiles.map(p => {
        const isEditing = selectedProfileId === p.id;
        const isEngineActive = state.activeProfile === p.id;
        const isEnabled = state.globalEnabled && !state.manualPaused;
        const remapCount = p.bindings.filter(b => (b.type || 'remap') === 'remap').length;
        const comboCount = p.bindings.filter(b => b.type === 'combo').length;

        return (
          <div
            key={p.id}
            className={`sidebar-item ${isEditing ? 'active' : ''}`}
            style={{
              position: 'relative',
              borderLeft: isEngineActive
                ? `3px solid ${isEnabled ? '#4ade80' : '#666'}`
                : '3px solid transparent',
              background: isEngineActive ? 'rgba(74, 222, 128, 0.06)' : undefined,
              flexWrap: 'wrap',
            }}
          >
            {/* Activate/Deactivate button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleActivateProfile(p.id);
              }}
              title={isEngineActive ? 'Deactivate profile' : 'Activate profile'}
              style={{
                width: 20,
                height: 20,
                borderRadius: '50%',
                border: isEngineActive
                  ? `2px solid ${isEnabled ? '#4ade80' : '#666'}`
                  : '2px solid var(--text-muted)',
                background: isEngineActive && isEnabled ? '#4ade80' : 'transparent',
                boxShadow: isEngineActive && isEnabled ? '0 0 8px rgba(74, 222, 128, 0.5)' : 'none',
                cursor: 'pointer',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                transition: 'all 0.15s',
              }}
            >
              {isEngineActive && isEnabled && (
                <span style={{ color: '#0f0f1a', fontSize: 11, fontWeight: 700, lineHeight: 1 }}>{'\u2713'}</span>
              )}
            </button>

            <div
              onClick={() => {
                onSelectProfile(p.id);
                onPageChange('remaps');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flex: 1,
                overflow: 'hidden',
                cursor: 'pointer',
              }}
            >
              <span className="icon">{p.name === 'Global' ? '\u{1F310}' : '\u{1F3AE}'}</span>
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {p.name}
              </span>

              {(remapCount > 0 || comboCount > 0) && (
                <span style={{ fontSize: 10, color: 'var(--text-muted)', marginLeft: 4 }}>
                  {remapCount > 0 && `${remapCount}R`}
                  {remapCount > 0 && comboCount > 0 && ' '}
                  {comboCount > 0 && `${comboCount}C`}
                </span>
              )}
            </div>

            {isEngineActive && (
              <span style={{
                fontSize: 9,
                fontWeight: 700,
                color: isEnabled ? '#4ade80' : '#666',
                letterSpacing: '0.05em',
                flexShrink: 0,
              }}>
                ACTIVE
              </span>
            )}

            {/* Chat detection toggle - shown when profile is selected for editing */}
            {isEditing && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  handleToggleChatDetection(p.id);
                }}
                title={p.chatDetection ? 'Chat detection ON - click to disable' : 'Chat detection OFF - click to enable'}
                style={{
                  width: '100%',
                  fontSize: 10,
                  color: p.chatDetection ? '#facc15' : 'var(--text-muted)',
                  cursor: 'pointer',
                  paddingLeft: 28,
                  marginTop: 2,
                  userSelect: 'none',
                }}
              >
                {p.chatDetection ? 'Chat detect: ON' : 'Chat detect: OFF'}
              </div>
            )}
          </div>
        );
      })}

      <div className="sidebar-spacer" />
      <div className="sidebar-item" onClick={() => window.hotkeyAPI.setManualPaused(!state.manualPaused)}>
        <span className="icon">{state.manualPaused ? '\u25B6' : '\u25AE\u25AE'}</span>
        {state.manualPaused ? 'Resume' : 'Pause All'}
      </div>
    </div>
  );
}

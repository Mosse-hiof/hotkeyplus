import React, { useState } from 'react';
import { AppProfile } from '../types';

interface Props {
  profiles: AppProfile[];
  selectedProfileId: string;
  onSave: (profiles: AppProfile[]) => void;
  onSelectProfile: (id: string) => void;
}

export default function ProfilesPage({ profiles, selectedProfileId, onSave, onSelectProfile }: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editingProfile, setEditingProfile] = useState<AppProfile | null>(null);
  const [processInput, setProcessInput] = useState('');

  const handleAdd = () => {
    setEditingProfile({
      id: Date.now().toString(),
      name: '',
      processNames: [],
      bindings: [],
      chatDetection: true,
    });
    setProcessInput('');
    setShowModal(true);
  };

  const handleEdit = (profile: AppProfile) => {
    setEditingProfile({ ...profile });
    setProcessInput(profile.processNames.join(', '));
    setShowModal(true);
  };

  const handleDelete = (id: string) => {
    if (id === 'global') return; // Can't delete global
    const updated = profiles.filter(p => p.id !== id);
    onSave(updated);
    if (selectedProfileId === id) {
      onSelectProfile('global');
    }
  };

  const handleSaveModal = () => {
    if (!editingProfile || !editingProfile.name.trim()) return;

    const processNames = processInput
      .split(',')
      .map(s => s.trim())
      .filter(s => s.length > 0);

    const profile = { ...editingProfile, processNames };

    const exists = profiles.find(p => p.id === profile.id);
    if (exists) {
      onSave(profiles.map(p => p.id === profile.id ? profile : p));
    } else {
      onSave([...profiles, profile]);
    }
    setShowModal(false);
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Profiles</h1>
        <button className="btn btn-primary" onClick={handleAdd}>+ New Profile</button>
      </div>

      <div className="binding-list">
        {profiles.map(profile => (
          <div className="binding-card" key={profile.id}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                {profile.name}
                {profile.id === 'global' && (
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 8 }}>Default</span>
                )}
              </div>
              {profile.processNames.length > 0 && (
                <div className="profile-processes">
                  {profile.processNames.map((pn, i) => (
                    <span className="process-chip" key={i}>{pn}</span>
                  ))}
                </div>
              )}
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                {profile.bindings.length} binding{profile.bindings.length !== 1 ? 's' : ''}
                {profile.chatDetection && ' · Chat detection ON'}
              </div>
            </div>
            <div className="binding-actions">
              <button className="btn btn-sm" onClick={() => handleEdit(profile)}>Edit</button>
              {profile.id !== 'global' && (
                <button className="btn btn-sm btn-danger" onClick={() => handleDelete(profile.id)}>Delete</button>
              )}
            </div>
          </div>
        ))}
      </div>

      {showModal && editingProfile && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <h2 className="modal-title">
              {profiles.find(p => p.id === editingProfile.id) ? 'Edit' : 'New'} Profile
            </h2>

            <div className="modal-field">
              <label>Profile Name</label>
              <input
                type="text"
                value={editingProfile.name}
                onChange={e => setEditingProfile({ ...editingProfile, name: e.target.value })}
                placeholder="e.g., Black Desert Online"
              />
            </div>

            <div className="modal-field">
              <label>Process Names (comma separated)</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={processInput}
                  onChange={e => setProcessInput(e.target.value)}
                  placeholder="e.g., BlackDesert64.exe, AION2.exe"
                  style={{ flex: 1 }}
                />
                <button
                  className="btn"
                  onClick={async () => {
                    const name = await window.hotkeyAPI.browseProcess();
                    if (name) {
                      setProcessInput(prev => prev ? `${prev}, ${name}` : name);
                    }
                  }}
                >
                  Browse
                </button>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                Type process names or click Browse to find the game .exe file.
              </div>
            </div>

            <div className="modal-field">
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, textTransform: 'none' }}>
                <input
                  type="checkbox"
                  checked={editingProfile.chatDetection}
                  onChange={e => setEditingProfile({ ...editingProfile, chatDetection: e.target.checked })}
                />
                Enable chat detection (auto-pause when typing in chat)
              </label>
            </div>

            <div className="modal-actions">
              <button className="btn" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleSaveModal}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

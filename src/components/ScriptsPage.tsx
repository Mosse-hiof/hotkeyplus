import React, { useState, useEffect } from 'react';
import { Script } from '../types';
import { getKeyName } from '../vk-names';
import KeyCaptureButton from './KeyCaptureButton';

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

const DEFAULT_SCRIPT: Script = {
  id: '',
  name: '',
  triggerKey: 0,
  keys: [],
  delayBetweenMs: 800,
  holdMs: 50,
  targetKey: 0x09, // TAB
  retargetEvery: 1,
  targetDelayMs: 1500,
  randomTimingMs: 30,
  enabled: true,
};

export default function ScriptsPage() {
  const [scripts, setScripts] = useState<Script[]>([]);
  const [running, setRunning] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<Script | null>(null);
  const [addingKey, setAddingKey] = useState(false);

  useEffect(() => {
    window.hotkeyAPI.getScripts().then(setScripts);
    const unsub = window.hotkeyAPI.onScriptStateChange(setRunning);
    return unsub;
  }, []);

  const save = (updated: Script[]) => {
    setScripts(updated);
    window.hotkeyAPI.saveScripts(updated);
  };

  const handleAdd = () => {
    setEditing({ ...DEFAULT_SCRIPT, id: generateId() });
    setAddingKey(false);
  };

  const handleEdit = (script: Script) => {
    setEditing({ ...script, keys: [...script.keys] });
    setAddingKey(false);
  };

  const handleDelete = (id: string) => {
    save(scripts.filter(s => s.id !== id));
  };

  const handleToggleEnabled = (id: string) => {
    save(scripts.map(s => s.id === id ? { ...s, enabled: !s.enabled } : s));
  };

  const handleSaveEdit = () => {
    if (!editing || !editing.name.trim() || editing.triggerKey === 0 || editing.keys.length === 0) return;
    const exists = scripts.find(s => s.id === editing.id);
    if (exists) {
      save(scripts.map(s => s.id === editing.id ? editing : s));
    } else {
      save([...scripts, editing]);
    }
    setEditing(null);
  };

  const removeKey = (index: number) => {
    if (!editing) return;
    const keys = [...editing.keys];
    keys.splice(index, 1);
    setEditing({ ...editing, keys });
  };

  const moveKey = (index: number, dir: -1 | 1) => {
    if (!editing) return;
    const keys = [...editing.keys];
    const newIdx = index + dir;
    if (newIdx < 0 || newIdx >= keys.length) return;
    [keys[index], keys[newIdx]] = [keys[newIdx], keys[index]];
    setEditing({ ...editing, keys });
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Scripts</h1>
        <button className="btn btn-primary" onClick={handleAdd}>+ New Script</button>
      </div>

      {scripts.length === 0 && !editing && (
        <div className="empty-state">
          <div className="icon">{'\u{1F4DC}'}</div>
          <p>No scripts yet. Create one to automate key rotations.</p>
          <button className="btn btn-primary" onClick={handleAdd}>Create Script</button>
        </div>
      )}

      <div className="binding-list">
        {scripts.map(script => (
          <div
            key={script.id}
            className={`binding-card ${!script.enabled ? 'binding-card-disabled' : ''}`}
          >
            <div className="binding-source">
              <div className="binding-key">{getKeyName(script.triggerKey)}</div>
              <div className="binding-label-inline">{running[script.id] ? 'Running' : 'Trigger'}</div>
            </div>
            <div className="binding-arrow">{'\u2192'}</div>
            <div className="binding-content">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 13 }}>{script.name}</strong>
                {running[script.id] && (
                  <span className="combo-tag" style={{ background: 'rgba(74, 222, 128, 0.15)', borderColor: 'rgba(74, 222, 128, 0.4)', color: '#4ade80' }}>
                    Running
                  </span>
                )}
              </div>
              <div className="binding-targets">
                {script.retargetEvery > 0 && (
                  <span className="combo-step-pill">
                    <span className="step-key">{getKeyName(script.targetKey)}</span>
                    <span className="step-arrow">{'\u2192'}</span>
                  </span>
                )}
                {script.keys.map((vk, i) => (
                  <span key={i} className="combo-step-pill">
                    <span className="step-key">{getKeyName(vk)}</span>
                    {i < script.keys.length - 1 && <span className="step-arrow">{'\u2192'}</span>}
                  </span>
                ))}
              </div>
              <div className="combo-tags">
                <span className="combo-tag">Delay: {script.delayBetweenMs}ms</span>
                {script.retargetEvery > 0 && (
                  <span className="combo-tag">Target every {script.retargetEvery === 1 ? 'loop' : `${script.retargetEvery} loops`}</span>
                )}
                {script.randomTimingMs > 0 && <span className="combo-tag">{'\u00B1'}{script.randomTimingMs}ms</span>}
              </div>
            </div>
            <div className="binding-actions">
              <label className="toggle" style={{ marginRight: 8 }}>
                <input
                  type="checkbox"
                  checked={script.enabled}
                  onChange={() => handleToggleEnabled(script.id)}
                />
                <span className="toggle-slider" />
              </label>
              <button className="btn btn-sm" onClick={() => handleEdit(script)}>Edit</button>
              <button className="btn btn-sm btn-danger" onClick={() => handleDelete(script.id)}>Del</button>
            </div>
          </div>
        ))}
      </div>

      {/* Edit/Create Modal */}
      {editing && (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <div className="modal" style={{ width: 640 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{scripts.find(s => s.id === editing.id) ? 'Edit Script' : 'New Script'}</h2>
              <span className="modal-close" onClick={() => setEditing(null)}>{'\u2715'}</span>
            </div>
            <div className="modal-body">
              {/* Name */}
              <div className="modal-field">
                <label>Name</label>
                <input
                  value={editing.name}
                  onChange={e => setEditing({ ...editing, name: e.target.value })}
                  placeholder="e.g. Aion 2 Combat Rotation"
                />
              </div>

              {/* Trigger Key */}
              <div className="modal-field">
                <label>Trigger Key (toggle on/off)</label>
                <KeyCaptureButton
                  value={editing.triggerKey}
                  onChange={vk => setEditing({ ...editing, triggerKey: vk })}
                  placeholder="Click to set trigger key"
                />
              </div>

              {/* Targeting */}
              <div className="script-section">
                <div className="script-section-title">Targeting</div>
                <div className="script-row">
                  <div className="script-field">
                    <label>Target Key</label>
                    <KeyCaptureButton
                      value={editing.targetKey}
                      onChange={vk => setEditing({ ...editing, targetKey: vk })}
                    />
                  </div>
                  <div className="script-field">
                    <label>Retarget Every</label>
                    <div className="step-input-group">
                      <input
                        type="number"
                        min={0}
                        value={editing.retargetEvery}
                        onChange={e => setEditing({ ...editing, retargetEvery: Math.max(0, parseInt(e.target.value) || 0) })}
                      />
                      <span className="step-unit">loops</span>
                    </div>
                    <div className="script-hint">0 = never, 1 = every loop</div>
                  </div>
                  <div className="script-field">
                    <label>Target Delay</label>
                    <div className="step-input-group">
                      <input
                        type="number"
                        min={0}
                        value={editing.targetDelayMs}
                        onChange={e => setEditing({ ...editing, targetDelayMs: Math.max(0, parseInt(e.target.value) || 0) })}
                      />
                      <span className="step-unit">ms</span>
                    </div>
                    <div className="script-hint">Wait after targeting (for move-to-target)</div>
                  </div>
                </div>
              </div>

              {/* Rotation Keys */}
              <div className="script-section">
                <div className="script-section-title">
                  Rotation Keys
                  <span className="combo-section-count">{editing.keys.length}</span>
                </div>
                <div className="script-keys-list">
                  {editing.keys.map((vk, i) => (
                    <div key={i} className="script-key-item">
                      <span className="step-number">{i + 1}</span>
                      <span className="step-key-chip" style={{ cursor: 'default' }}>
                        {getKeyName(vk)}
                      </span>
                      <div className="step-header-actions">
                        <button
                          className="btn-step-action"
                          disabled={i === 0}
                          onClick={() => moveKey(i, -1)}
                          title="Move up"
                        >{'\u2191'}</button>
                        <button
                          className="btn-step-action"
                          disabled={i === editing.keys.length - 1}
                          onClick={() => moveKey(i, 1)}
                          title="Move down"
                        >{'\u2193'}</button>
                        <button
                          className="btn-step-action btn-step-danger"
                          onClick={() => removeKey(i)}
                          title="Remove"
                        >{'\u2715'}</button>
                      </div>
                    </div>
                  ))}
                </div>
                {addingKey ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <KeyCaptureButton
                      value={0}
                      onChange={vk => {
                        setEditing({ ...editing, keys: [...editing.keys, vk] });
                        // Stay in adding mode for quick multi-add
                      }}
                      placeholder="Press a key to add..."
                    />
                    <button className="btn btn-sm" onClick={() => setAddingKey(false)}>Done</button>
                  </div>
                ) : (
                  <button className="btn btn-add-step" onClick={() => setAddingKey(true)}>
                    + Add Key
                  </button>
                )}
              </div>

              {/* Timing */}
              <div className="script-section">
                <div className="script-section-title">Timing</div>
                <div className="script-row">
                  <div className="script-field">
                    <label>Delay Between Keys</label>
                    <div className="step-input-group">
                      <input
                        type="number"
                        min={10}
                        value={editing.delayBetweenMs}
                        onChange={e => setEditing({ ...editing, delayBetweenMs: Math.max(10, parseInt(e.target.value) || 10) })}
                      />
                      <span className="step-unit">ms</span>
                    </div>
                    <div className="script-hint">Time between each key press (GCD)</div>
                  </div>
                  <div className="script-field">
                    <label>Key Hold Duration</label>
                    <div className="step-input-group">
                      <input
                        type="number"
                        min={10}
                        value={editing.holdMs}
                        onChange={e => setEditing({ ...editing, holdMs: Math.max(10, parseInt(e.target.value) || 10) })}
                      />
                      <span className="step-unit">ms</span>
                    </div>
                    <div className="script-hint">How long each key is held down</div>
                  </div>
                  <div className="script-field">
                    <label>Random Variation</label>
                    <div className="step-input-group">
                      <input
                        type="number"
                        min={0}
                        value={editing.randomTimingMs}
                        onChange={e => setEditing({ ...editing, randomTimingMs: Math.max(0, parseInt(e.target.value) || 0) })}
                      />
                      <span className="step-unit">{'\u00B1'}ms</span>
                    </div>
                    <div className="script-hint">Humanized timing variation</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <div className="modal-footer-right">
                <button
                  className="btn btn-primary"
                  disabled={!editing.name.trim() || editing.triggerKey === 0 || editing.keys.length === 0}
                  onClick={handleSaveEdit}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

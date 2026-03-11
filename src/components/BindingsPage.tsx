import { useState } from 'react';
import { AppProfile, KeyBinding, RemapMode, BindingType, ComboStep } from '../types';
import { getKeyName } from '../vk-names';
import KeyCaptureButton from './KeyCaptureButton';

interface Props {
  profile: AppProfile;
  profiles: AppProfile[];
  onSave: (profiles: AppProfile[]) => void;
  bindingType: BindingType;
}

const DEFAULT_BINDING: KeyBinding = {
  id: '',
  sourceKey: 0,
  targetKeys: [],
  mode: 'simultaneous',
  sequenceDelayMs: 20,
  repeatRemap: false,
  repeatDelayMs: 50,
  type: 'remap',
  comboSteps: [],
  repeatWhileHeld: false,
  toggleMode: false,
  chainToComboId: null,
  autoWeave: false,
  autoWeaveKey: 0x01,
  autoWeaveHoldMs: 80,
  randomTimingMs: 0,
  enabled: true,
  label: '',
};

export default function BindingsPage({ profile, profiles, onSave, bindingType }: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editingBinding, setEditingBinding] = useState<KeyBinding | null>(null);

  const isCombo = bindingType === 'combo';
  const pageTitle = isCombo ? 'Combos' : 'Remaps';
  const filteredBindings = profile.bindings.filter(b => (b.type || 'remap') === bindingType);

  // Get all combo bindings across current profile for chain-to dropdown
  const allCombos = profile.bindings.filter(b => b.type === 'combo');

  const updateBinding = (bindingId: string, updates: Partial<KeyBinding>) => {
    const updated = profiles.map(p => {
      if (p.id !== profile.id) return p;
      return {
        ...p,
        bindings: p.bindings.map(b =>
          b.id === bindingId ? { ...b, ...updates } : b
        ),
      };
    });
    onSave(updated);
  };

  const deleteBinding = (bindingId: string) => {
    const updated = profiles.map(p => {
      if (p.id !== profile.id) return p;
      return { ...p, bindings: p.bindings.filter(b => b.id !== bindingId) };
    });
    onSave(updated);
  };

  const addBinding = (binding: KeyBinding) => {
    const updated = profiles.map(p => {
      if (p.id !== profile.id) return p;
      return { ...p, bindings: [...p.bindings, binding] };
    });
    onSave(updated);
  };

  const handleEdit = (binding: KeyBinding) => {
    setEditingBinding({
      ...DEFAULT_BINDING,
      ...binding,
      comboSteps: binding.comboSteps || [],
      type: binding.type || 'remap',
      repeatWhileHeld: binding.repeatWhileHeld || false,
      toggleMode: binding.toggleMode || false,
      chainToComboId: binding.chainToComboId || null,
      autoWeave: binding.autoWeave || false,
      autoWeaveKey: binding.autoWeaveKey || 0x01,
      autoWeaveHoldMs: binding.autoWeaveHoldMs || 80,
      randomTimingMs: binding.randomTimingMs || 0,
    });
    setShowModal(true);
  };

  const handleAdd = () => {
    setEditingBinding({ ...DEFAULT_BINDING, id: Date.now().toString(), type: bindingType });
    setShowModal(true);
  };

  const handleSaveModal = () => {
    if (!editingBinding || editingBinding.sourceKey === 0) return;

    if (editingBinding.type === 'remap' && editingBinding.targetKeys.length === 0) return;
    if (editingBinding.type === 'combo' && editingBinding.comboSteps.length === 0) return;

    const exists = profile.bindings.find(b => b.id === editingBinding.id);
    if (exists) {
      updateBinding(editingBinding.id, editingBinding);
    } else {
      addBinding(editingBinding);
    }
    setShowModal(false);
    setEditingBinding(null);
  };

  // --- Combo step helpers ---
  const addComboStep = () => {
    if (!editingBinding) return;
    setEditingBinding({
      ...editingBinding,
      comboSteps: [...editingBinding.comboSteps, { keys: [], holdMs: 100, delayAfterMs: 50, varianceMs: 0 }],
    });
  };

  const updateComboStep = (idx: number, updates: Partial<ComboStep>) => {
    if (!editingBinding) return;
    const steps = editingBinding.comboSteps.map((s, i) =>
      i === idx ? { ...s, ...updates } : s
    );
    setEditingBinding({ ...editingBinding, comboSteps: steps });
  };

  const removeComboStep = (idx: number) => {
    if (!editingBinding) return;
    setEditingBinding({
      ...editingBinding,
      comboSteps: editingBinding.comboSteps.filter((_, i) => i !== idx),
    });
  };

  const moveComboStep = (idx: number, direction: -1 | 1) => {
    if (!editingBinding) return;
    const newIdx = idx + direction;
    if (newIdx < 0 || newIdx >= editingBinding.comboSteps.length) return;
    const steps = [...editingBinding.comboSteps];
    [steps[idx], steps[newIdx]] = [steps[newIdx], steps[idx]];
    setEditingBinding({ ...editingBinding, comboSteps: steps });
  };

  const duplicateComboStep = (idx: number) => {
    if (!editingBinding) return;
    const step = editingBinding.comboSteps[idx];
    const steps = [...editingBinding.comboSteps];
    steps.splice(idx + 1, 0, { ...step, keys: [...step.keys] });
    setEditingBinding({ ...editingBinding, comboSteps: steps });
  };

  const addKeyToStep = (stepIdx: number, vk: number) => {
    if (!editingBinding) return;
    const step = editingBinding.comboSteps[stepIdx];
    if (step.keys.includes(vk)) return;
    updateComboStep(stepIdx, { keys: [...step.keys, vk] });
  };

  const removeKeyFromStep = (stepIdx: number, keyIdx: number) => {
    if (!editingBinding) return;
    const step = editingBinding.comboSteps[stepIdx];
    updateComboStep(stepIdx, { keys: step.keys.filter((_, i) => i !== keyIdx) });
  };

  // --- Render binding summary ---
  const renderBindingSummary = (binding: KeyBinding) => {
    const type = binding.type || 'remap';
    if (type === 'combo') {
      const steps = binding.comboSteps || [];
      return (
        <div className="binding-targets combo-summary">
          {steps.map((step, i) => (
            <span key={i} className="combo-step-pill">
              {step.keys.map((vk, j) => (
                <span key={j}>
                  <span className="step-key">{getKeyName(vk)}</span>
                  {j < step.keys.length - 1 && <span className="step-plus">+</span>}
                </span>
              ))}
              {i < steps.length - 1 && <span className="step-arrow">{'\u2192'}</span>}
            </span>
          ))}
        </div>
      );
    }

    return (
      <div className="binding-targets">
        {binding.targetKeys.map((vk, i) => (
          <div className="binding-key" key={i}>{getKeyName(vk)}</div>
        ))}
      </div>
    );
  };

  const renderBindingTags = (binding: KeyBinding) => {
    const tags: string[] = [];
    const type = binding.type || 'remap';

    if (type === 'combo') {
      if (binding.toggleMode) tags.push('Toggle');
      else if (binding.repeatWhileHeld) tags.push('Hold');
      if (binding.autoWeave) tags.push('Weave');
      if (binding.randomTimingMs) tags.push(`\u00B1${binding.randomTimingMs}ms`);
      if (binding.chainToComboId) {
        const chainTarget = allCombos.find(c => c.id === binding.chainToComboId);
        tags.push(`\u2192 ${chainTarget?.label || chainTarget?.id?.slice(-4) || '?'}`);
      }
    } else {
      if (binding.repeatRemap) tags.push(`Repeat ${binding.repeatDelayMs || 50}ms`);
      if (binding.targetKeys.length > 1) tags.push(binding.mode === 'sequence' ? 'Sequence' : 'Simultaneous');
    }

    if (tags.length === 0) return null;
    return (
      <div className="combo-tags">
        {tags.map((t, i) => <span key={i} className="combo-tag">{t}</span>)}
      </div>
    );
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{pageTitle} — {profile.name}</h1>
        <button className="btn btn-primary" onClick={handleAdd}>
          + Add {isCombo ? 'Combo' : 'Remap'}
        </button>
      </div>

      {filteredBindings.length === 0 ? (
        <div className="empty-state">
          <div className="icon">{isCombo ? '\u26A1' : '\u2328'}</div>
          <p>
            {isCombo
              ? 'No combos yet. Click "Add Combo" to create a multi-step key sequence.'
              : 'No remaps yet. Click "Add Remap" to remap a key to one or more other keys.'}
          </p>
          <button className="btn btn-primary" onClick={handleAdd}>
            + Add {isCombo ? 'Combo' : 'Remap'}
          </button>
        </div>
      ) : (
        <div className="binding-list">
          {filteredBindings.map(binding => (
            <div className={`binding-card ${!binding.enabled ? 'binding-card-disabled' : ''}`} key={binding.id}>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={binding.enabled}
                  onChange={(e) => updateBinding(binding.id, { enabled: e.target.checked })}
                />
                <span className="toggle-slider" />
              </label>

              <div className="binding-source">
                <div className="binding-key">{getKeyName(binding.sourceKey)}</div>
                {binding.label && <span className="binding-label-inline">{binding.label}</span>}
              </div>

              <span className="binding-arrow">{'\u2192'}</span>

              <div className="binding-content">
                {renderBindingSummary(binding)}
                {renderBindingTags(binding)}
              </div>

              <div className="binding-actions">
                <button className="btn btn-sm" onClick={() => handleEdit(binding)}>Edit</button>
                <button className="btn btn-sm btn-danger" onClick={() => deleteBinding(binding.id)}>Del</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && editingBinding && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div
            className={`modal ${isCombo ? 'modal-combo' : ''}`}
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="modal-header">
              <h2 className="modal-title">
                {profile.bindings.find(b => b.id === editingBinding.id)
                  ? `Edit ${isCombo ? 'Combo' : 'Remap'}`
                  : `New ${isCombo ? 'Combo' : 'Remap'}`}
              </h2>
              <button
                className="btn btn-icon modal-close"
                onClick={() => setShowModal(false)}
                title="Close"
              >
                {'\u2715'}
              </button>
            </div>

            <div className="modal-body">
              {isCombo ? (
                /* === COMBO LAYOUT: Two columns === */
                <div className="combo-layout">
                  {/* Left column: Trigger + Steps */}
                  <div className="combo-left">
                    {/* Trigger Key */}
                    <div className="combo-section">
                      <div className="combo-section-header">Trigger Key</div>
                      <KeyCaptureButton
                        value={editingBinding.sourceKey}
                        onChange={(vk) => setEditingBinding({ ...editingBinding, sourceKey: vk })}
                      />
                    </div>

                    {/* Steps */}
                    <div className="combo-section">
                      <div className="combo-section-header">
                        Steps
                        <span className="combo-section-count">{editingBinding.comboSteps.length}</span>
                      </div>

                      <div className="combo-steps-list">
                        {editingBinding.comboSteps.map((step, stepIdx) => (
                          <div key={stepIdx} className="combo-step-card">
                            <div className="step-header">
                              <span className="step-number">{stepIdx + 1}</span>
                              <div className="step-header-actions">
                                <button
                                  className="btn-step-action"
                                  onClick={() => moveComboStep(stepIdx, -1)}
                                  disabled={stepIdx === 0}
                                  title="Move up"
                                >{'\u2191'}</button>
                                <button
                                  className="btn-step-action"
                                  onClick={() => moveComboStep(stepIdx, 1)}
                                  disabled={stepIdx === editingBinding.comboSteps.length - 1}
                                  title="Move down"
                                >{'\u2193'}</button>
                                <button
                                  className="btn-step-action"
                                  onClick={() => duplicateComboStep(stepIdx)}
                                  title="Duplicate"
                                >{'\u2398'}</button>
                                <button
                                  className="btn-step-action btn-step-danger"
                                  onClick={() => removeComboStep(stepIdx)}
                                  title="Remove"
                                >{'\u2715'}</button>
                              </div>
                            </div>

                            {/* Keys in step */}
                            <div className="step-keys">
                              {step.keys.map((vk, keyIdx) => (
                                <div
                                  key={keyIdx}
                                  className="step-key-chip"
                                  onClick={() => removeKeyFromStep(stepIdx, keyIdx)}
                                  title="Click to remove"
                                >
                                  {getKeyName(vk)} <span className="chip-x">{'\u00D7'}</span>
                                </div>
                              ))}
                              <KeyCaptureButton
                                value={0}
                                onChange={(vk) => addKeyToStep(stepIdx, vk)}
                                placeholder="+ Key"
                              />
                            </div>

                            {/* Timing row */}
                            <div className="step-timing">
                              <div className="step-timing-field">
                                <label>Hold</label>
                                <div className="step-input-group">
                                  <input
                                    type="number"
                                    value={step.holdMs}
                                    onChange={(e) => updateComboStep(stepIdx, { holdMs: parseInt(e.target.value) || 50 })}
                                    min={10}
                                    max={5000}
                                  />
                                  <span className="step-unit">ms</span>
                                </div>
                              </div>
                              <div className="step-timing-field">
                                <label>Delay</label>
                                <div className="step-input-group">
                                  <input
                                    type="number"
                                    value={step.delayAfterMs}
                                    onChange={(e) => updateComboStep(stepIdx, { delayAfterMs: parseInt(e.target.value) || 30 })}
                                    min={0}
                                    max={5000}
                                  />
                                  <span className="step-unit">ms</span>
                                </div>
                              </div>
                              <div className="step-timing-field">
                                <label>{'\u00B1'} Var</label>
                                <div className="step-input-group">
                                  <input
                                    type="number"
                                    value={step.varianceMs || 0}
                                    onChange={(e) => updateComboStep(stepIdx, { varianceMs: parseInt(e.target.value) || 0 })}
                                    min={0}
                                    max={200}
                                    title="Per-step random variance (0 = use global)"
                                  />
                                  <span className="step-unit">ms</span>
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <button className="btn btn-add-step" onClick={addComboStep}>
                        + Add Step
                      </button>
                    </div>
                  </div>

                  {/* Right column: Options */}
                  <div className="combo-right">
                    {/* Behavior */}
                    <div className="combo-section">
                      <div className="combo-section-header">Behavior</div>

                      <div className="option-group">
                        <label className="option-row">
                          <input
                            type="radio"
                            name="comboRepeatMode"
                            checked={!editingBinding.repeatWhileHeld && !editingBinding.toggleMode}
                            onChange={() => setEditingBinding({
                              ...editingBinding,
                              repeatWhileHeld: false,
                              toggleMode: false,
                            })}
                          />
                          <div>
                            <div className="option-label">Single fire</div>
                            <div className="option-desc">Run combo once per press</div>
                          </div>
                        </label>

                        <label className="option-row">
                          <input
                            type="radio"
                            name="comboRepeatMode"
                            checked={editingBinding.repeatWhileHeld && !editingBinding.toggleMode}
                            onChange={() => setEditingBinding({
                              ...editingBinding,
                              repeatWhileHeld: true,
                              toggleMode: false,
                            })}
                          />
                          <div>
                            <div className="option-label">Hold to repeat</div>
                            <div className="option-desc">Loops while key is held down</div>
                          </div>
                        </label>

                        <label className="option-row">
                          <input
                            type="radio"
                            name="comboRepeatMode"
                            checked={editingBinding.toggleMode}
                            onChange={() => setEditingBinding({
                              ...editingBinding,
                              repeatWhileHeld: false,
                              toggleMode: true,
                            })}
                          />
                          <div>
                            <div className="option-label">Toggle mode</div>
                            <div className="option-desc">Press to start, press again to stop</div>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* Auto-Weave */}
                    <div className="combo-section">
                      <div className="combo-section-header">Auto-Weave</div>
                      <label className="option-row">
                        <input
                          type="checkbox"
                          checked={editingBinding.autoWeave}
                          onChange={(e) => setEditingBinding({ ...editingBinding, autoWeave: e.target.checked })}
                        />
                        <div>
                          <div className="option-label">Insert key between steps</div>
                          <div className="option-desc">Presses a key between each combo step</div>
                        </div>
                      </label>

                      {editingBinding.autoWeave && (
                        <div className="option-sub">
                          <div className="option-inline">
                            <label>Key</label>
                            <KeyCaptureButton
                              value={editingBinding.autoWeaveKey}
                              onChange={(vk) => setEditingBinding({ ...editingBinding, autoWeaveKey: vk })}
                              placeholder="Key..."
                            />
                          </div>
                          <div className="option-inline">
                            <label>Hold</label>
                            <div className="step-input-group">
                              <input
                                type="number"
                                value={editingBinding.autoWeaveHoldMs}
                                onChange={(e) => setEditingBinding({ ...editingBinding, autoWeaveHoldMs: parseInt(e.target.value) || 80 })}
                                min={10}
                                max={2000}
                              />
                              <span className="step-unit">ms</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Timing */}
                    <div className="combo-section">
                      <div className="combo-section-header">Timing</div>
                      <div className="option-inline">
                        <label>Global variance {'\u00B1'}</label>
                        <div className="step-input-group">
                          <input
                            type="number"
                            value={editingBinding.randomTimingMs}
                            onChange={(e) => setEditingBinding({ ...editingBinding, randomTimingMs: parseInt(e.target.value) || 0 })}
                            min={0}
                            max={200}
                          />
                          <span className="step-unit">ms</span>
                        </div>
                      </div>
                      <div className="option-hint">Adds random variation to all delays. Per-step variance overrides this.</div>
                    </div>

                    {/* Chaining */}
                    <div className="combo-section">
                      <div className="combo-section-header">Chain</div>
                      <div className="option-inline">
                        <label>After finish, run</label>
                        <select
                          value={editingBinding.chainToComboId || ''}
                          onChange={(e) => setEditingBinding({ ...editingBinding, chainToComboId: e.target.value || null })}
                          className="chain-select"
                        >
                          <option value="">None</option>
                          {allCombos
                            .filter(c => c.id !== editingBinding.id)
                            .map(c => (
                              <option key={c.id} value={c.id}>
                                {getKeyName(c.sourceKey)}{c.label ? ` — ${c.label}` : ''}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="option-hint">Automatically starts another combo when this one completes.</div>
                    </div>

                    {/* Label */}
                    <div className="combo-section">
                      <div className="combo-section-header">Label</div>
                      <input
                        type="text"
                        value={editingBinding.label}
                        onChange={(e) => setEditingBinding({ ...editingBinding, label: e.target.value })}
                        placeholder="e.g., BDO Succession combo"
                        className="label-input"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                /* === REMAP LAYOUT === */
                <>
                  {/* Source Key */}
                  <div className="modal-field">
                    <label>Trigger Key</label>
                    <KeyCaptureButton
                      value={editingBinding.sourceKey}
                      onChange={(vk) => setEditingBinding({ ...editingBinding, sourceKey: vk })}
                    />
                  </div>

                  <div className="modal-field">
                    <label>Target Keys</label>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                      {editingBinding.targetKeys.map((vk, i) => (
                        <div
                          key={i}
                          className="step-key-chip"
                          onClick={() => {
                            const newTargets = editingBinding.targetKeys.filter((_, idx) => idx !== i);
                            setEditingBinding({ ...editingBinding, targetKeys: newTargets });
                          }}
                          title="Click to remove"
                        >
                          {getKeyName(vk)} <span className="chip-x">{'\u00D7'}</span>
                        </div>
                      ))}
                    </div>
                    <KeyCaptureButton
                      value={0}
                      onChange={(vk) => {
                        if (!editingBinding.targetKeys.includes(vk)) {
                          setEditingBinding({
                            ...editingBinding,
                            targetKeys: [...editingBinding.targetKeys, vk],
                          });
                        }
                      }}
                      placeholder="Press key to add..."
                    />
                  </div>

                  {editingBinding.targetKeys.length > 1 && (
                    <div className="modal-field">
                      <label>Mode</label>
                      <select
                        value={editingBinding.mode}
                        onChange={(e) => setEditingBinding({
                          ...editingBinding,
                          mode: e.target.value as RemapMode,
                        })}
                      >
                        <option value="simultaneous">Simultaneous (all at once)</option>
                        <option value="sequence">Sequence (one after another)</option>
                      </select>
                    </div>
                  )}

                  {editingBinding.mode === 'sequence' && editingBinding.targetKeys.length > 1 && (
                    <div className="modal-field">
                      <label>Sequence Delay (ms)</label>
                      <input
                        type="number"
                        value={editingBinding.sequenceDelayMs}
                        onChange={(e) => setEditingBinding({
                          ...editingBinding,
                          sequenceDelayMs: parseInt(e.target.value) || 20,
                        })}
                        min={0}
                        max={1000}
                      />
                    </div>
                  )}

                  {/* Repeat while held */}
                  <div className="modal-field">
                    <label>Behavior</label>
                    <label className="option-row">
                      <input
                        type="checkbox"
                        checked={editingBinding.repeatRemap}
                        onChange={(e) => setEditingBinding({ ...editingBinding, repeatRemap: e.target.checked })}
                      />
                      <div>
                        <div className="option-label">Repeat while held</div>
                        <div className="option-desc">Continuously presses and releases target keys while the trigger is held down</div>
                      </div>
                    </label>

                    {editingBinding.repeatRemap && (
                      <div className="option-sub">
                        <div className="option-inline">
                          <label>Repeat delay</label>
                          <div className="step-input-group">
                            <input
                              type="number"
                              value={editingBinding.repeatDelayMs}
                              onChange={(e) => setEditingBinding({ ...editingBinding, repeatDelayMs: parseInt(e.target.value) || 50 })}
                              min={10}
                              max={2000}
                            />
                            <span className="step-unit">ms</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="modal-field">
                    <label>Label</label>
                    <input
                      type="text"
                      value={editingBinding.label}
                      onChange={(e) => setEditingBinding({ ...editingBinding, label: e.target.value })}
                      placeholder="e.g., Quick remap for potions"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="modal-footer">
              <button className="btn" onClick={() => setShowModal(false)}>Cancel</button>
              <div className="modal-footer-right">
                {isCombo && editingBinding.comboSteps.length > 0 && (
                  <button
                    className="btn btn-test"
                    onClick={() => window.hotkeyAPI.testCombo(editingBinding)}
                  >
                    Test Combo
                  </button>
                )}
                <button
                  className="btn btn-primary"
                  onClick={handleSaveModal}
                  disabled={
                    editingBinding.sourceKey === 0 ||
                    (!isCombo && editingBinding.targetKeys.length === 0) ||
                    (isCombo && editingBinding.comboSteps.length === 0)
                  }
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

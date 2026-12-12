import React, { useState } from 'react';
import { Eye, EyeOff, Volume2, Footprints, Globe2, Power, RefreshCw, Check } from 'lucide-react';
import Critter from './Critter';
import { api, Modal, modelName } from './ui';
import './companion.css';

export function Switch({ label, value, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={value}
      className="switch"
      disabled={disabled}
      onClick={() => onChange(!value)}
    >
      <span />
    </button>
  );
}
function Row({ icon: Icon, label, detail, value, onChange, disabled }) {
  return (
    <div className="option-row">
      <Icon />
      <div>
        <strong>{label}</strong>
        <small>{detail}</small>
      </div>
      <Switch {...{ label, value, onChange, disabled }} />
    </div>
  );
}
export function CompanionSettings({ standby, config, close, settings }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [choices, setChoices] = useState(null);
  const [look, setLook] = useState([0, 0]);
  async function save(input) {
    setError('');
    setPending(true);
    try {
      await api.companionPrefs(input);
      setChoices(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  const bind = (key) => ({ value: !!standby[key], onChange: (value) => save({ [key]: value }), disabled: pending });
  async function pick() {
    setPending(true);
    setError('');
    try {
      setChoices(await api.companionWindows());
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <Modal label="Desktop companion" close={close} className="companion-settings">
      <div
        className="den"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setLook([((e.clientX - r.x) / r.width) * 2 - 1, ((e.clientY - r.y) / r.height) * 2 - 1]);
        }}
        onPointerLeave={() => setLook([0, 0])}
      >
        <div className="mini-meg">
          <Critter lookX={look[0]} lookY={look[1]} mood={standby.enabled ? 'idle' : 'sleep'} reduced={reduced} />
        </div>
        <div>
          <h3>{standby.enabled ? 'Ready to roam' : 'Meet Meg'}</h3>
          <p>
            Close the workspace to bring Meg onto your desktop. Drag to fling, click to chat or double-click to return.
          </p>
        </div>
      </div>
      <Row icon={Power} label="Standby" detail="Keep Meg around when you close the window." {...bind('enabled')} />
      <Row icon={Footprints} label="Roam" detail="Take short walks along the edges of your screen." {...bind('roam')} />
      <Row icon={Volume2} label="Soft chime" detail="Play a quiet note when Meg speaks." {...bind('chime')} />
      <div className="vision-box">
        <div className="vision-title">
          {standby.target ? <Eye /> : <EyeOff />}
          <strong>Window observation</strong>
          {standby.target && (
            <button className="link" onClick={() => save({ token: null })}>
              Stop sharing
            </button>
          )}
        </div>
        {!standby.canSee ? (
          <>
            <p>Connect a local vision model for screen-aware comments. Meg can roam without one.</p>
            <button className="secondary" onClick={settings}>
              Model settings
            </button>
          </>
        ) : (
          <>
            <p>
              Only in standby, Meg samples one window for {modelName(config)} on this computer. Sharing ends when you
              return. Use a trusted local server and avoid sensitive windows.
            </p>
            {!choices ? (
              <button disabled={pending} className="secondary selection" onClick={pick}>
                {standby.target || 'Choose window'}
              </button>
            ) : (
              <>
                <div className="choice-list">
                  {!choices.length && <p>No visible windows. Open the app you want to share first.</p>}
                  {choices.some((c) => c.duplicate) && (
                    <p>Two or more windows share a title. Rename or close the duplicates, then refresh.</p>
                  )}
                  {choices.map((c) => (
                    <button
                      key={c.token}
                      disabled={pending || c.duplicate}
                      title={c.name}
                      onClick={() => save({ enabled: true, token: c.token })}
                    >
                      {c.selected ? <Check /> : <Eye />}
                      <span>{c.name}</span>
                    </button>
                  ))}
                </div>
                <div className="choice-actions">
                  <button className="link" onClick={pick}>
                    <RefreshCw />
                    Refresh
                  </button>
                  <button className="link" onClick={() => setChoices(null)}>
                    Cancel
                  </button>
                </div>
                <small>
                  Choosing a window turns on standby. Sharing ends when you return to Meg or the window title changes.
                </small>
              </>
            )}
            <label className="cadence">
              Check for changes
              <select value={standby.period} onChange={(e) => save({ period: Number(e.target.value) })}>
                <option value={0}>Only when asked</option>
                <option value={45}>Every 45 seconds</option>
                <option value={90}>Every 90 seconds</option>
                <option value={180}>Every 3 minutes</option>
              </select>
            </label>
            <Row
              icon={Globe2}
              label="Offer lookups"
              detail="Ask before sending a public topic to Wikipedia."
              {...bind('lookup')}
            />
          </>
        )}
      </div>
      {error && <p className="notice">{error}</p>}
      <footer>
        <button className="plain" onClick={() => api.quit()}>
          Quit Meg
        </button>
        <button className="primary" onClick={close}>
          Done
        </button>
      </footer>
    </Modal>
  );
}

import React, { useState } from 'react';
import {
  Eye,
  Volume2,
  Footprints,
  Globe2,
  Power,
  RefreshCw,
  Check,
  ArrowRight,
  ChevronLeft,
  Monitor,
  ShieldCheck,
} from 'lucide-react';
import { Character, characters } from './Characters';
import { api, Modal, modelName } from './ui';
import './companion.css';
import './welcome.css';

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
        {detail && <small>{detail}</small>}
      </div>
      <Switch {...{ label, value, onChange, disabled }} />
    </div>
  );
}
function Portrait({ kind }) {
  const [{ x, y }, setLook] = useState({ x: 0, y: 0 });
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
  const character = characters.find((c) => c.id === kind) || characters[0];
  return (
    <div
      className="portrait"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setLook({ x: (2 * (e.clientX - r.x)) / r.width - 1, y: (2 * (e.clientY - r.y)) / r.height - 1 });
      }}
      onPointerLeave={() => setLook({ x: 0, y: 0 })}
      aria-hidden="true"
    >
      <div className="portrait-scene" />
      <div key={kind} className="companion-stage" data-kind={kind}>
        <h3>{character.name}</h3>
        <span>{character.description}</span>
        <div className="speech" style={{ '--tail': '50%' }}>
          Hey, I’m Meg.
        </div>
        <div className="portrait-actor">
          <Character kind={kind} lookX={x} lookY={y} mood="idle" reduced={reduced} />
        </div>
      </div>
    </div>
  );
}
function Cast({ kind, choose, disabled }) {
  return (
    <div className="cast" role="group" aria-label="Pick a companion">
      {characters.map((c) => (
        <button
          key={c.id}
          disabled={disabled}
          aria-label={c.name}
          aria-pressed={kind === c.id}
          onClick={() => choose(c.id)}
        >
          <span>
            <Character kind={c.id} mood="idle" reduced />
          </span>
          {c.name}
          {kind === c.id && <Check />}
        </button>
      ))}
    </div>
  );
}

function Lookups({ value, change, disabled }) {
  return (
    <div className="lookups">
      <div className="lookup-heading">
        <Globe2 />
        Online lookups
      </div>
      <div className="levels" role="group" aria-label="Online lookups">
        {[
          ['off', 'Off'],
          ['ask', 'Ask first'],
          ['auto', 'Automatic'],
        ].map(([id, label]) => (
          <button key={id} aria-pressed={value === id} onClick={() => change(id)} disabled={disabled}>
            {label}
          </button>
        ))}
      </div>
      <p aria-live="polite">
        {value === 'auto'
          ? 'Meg can send game, show and music titles from your message or shared window title to Steam, Apple or Wikipedia without asking. Other topics need approval.'
          : value === 'ask'
            ? 'Meg shows you the topic before sending it to Steam, Apple or Wikipedia. Images stay with your local model.'
            : 'Meg stays offline for lookups. You can change this anytime in Standby.'}
      </p>
    </div>
  );
}

export function CompanionSettings({ standby, config, close, settings, welcome = false, showSharing = false }) {
  const [draft, setDraft] = useState(standby);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [choices, setChoices] = useState(null);
  const [sharing, setSharing] = useState(showSharing || (!welcome && !!standby.target));
  const prefs = welcome ? draft : standby;
  async function save(input, exit = false) {
    if (pending) return;
    if (welcome && !exit) {
      setDraft((old) => ({ ...old, ...input }));
      return;
    }
    setError('');
    setPending(true);
    try {
      await api.companionPrefs(input);
      setChoices(null);
      if (exit) close();
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  function dismiss() {
    if (pending) return;
    if (welcome) save({ setupComplete: true }, true);
    else close();
  }
  const bind = (key) => ({ value: !!prefs[key], onChange: (value) => save({ [key]: value }), disabled: pending });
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
  return (
    <Modal
      label={welcome ? 'Meet Meg' : 'Desktop companion'}
      close={dismiss}
      className={'companion-settings' + (welcome ? ' welcome' : '')}
    >
      <Portrait kind={prefs.kind} />
      <div className="companion-options">
        {sharing ? (
          <div className="sharing-page">
            <button
              className="link back"
              onClick={() => {
                setSharing(false);
                setChoices(null);
                setError('');
              }}
              disabled={pending}
            >
              <ChevronLeft />
              Companion settings
            </button>
            <div className="vision-box">
              <div className="vision-title">
                <Monitor />
                <strong>Window sharing</strong>
                {standby.target && (
                  <button className="link" onClick={() => save({ token: null })} disabled={pending}>
                    Stop sharing
                  </button>
                )}
              </div>
              {!standby.canSee ? (
                <>
                  <p>Connect a local vision model to chat about a game, video or app. Meg can still roam offline.</p>
                  <button className="secondary" onClick={settings}>
                    Model settings
                  </button>
                </>
              ) : (
                <>
                  <p>
                    In standby, Meg sends occasional snapshots of one window to {modelName(config)} on this computer.
                    Choose a trusted local server and avoid private windows.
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
                          <p>Some windows share a title. Rename or close the duplicates, then refresh.</p>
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
                        <button className="link" onClick={pick} disabled={pending}>
                          <RefreshCw />
                          Refresh
                        </button>
                        <button className="link" onClick={() => setChoices(null)} disabled={pending}>
                          Cancel
                        </button>
                      </div>
                    </>
                  )}
                  <p>
                    Choosing a window turns on standby. Sharing ends when you return to Meg or the window title changes.
                  </p>
                  <label className="cadence">
                    Check for changes
                    <select
                      value={standby.period}
                      disabled={pending}
                      onChange={(e) => save({ period: Number(e.target.value) })}
                    >
                      <option value={0}>Only when asked</option>
                      <option value={45}>Every 45 seconds</option>
                      <option value={90}>Every 90 seconds</option>
                      <option value={180}>Every 3 minutes</option>
                    </select>
                  </label>
                </>
              )}
            </div>
            <p className="companion-note">
              Click Meg to chat, double-click to return or drag to fling. Tap the eye to pause sharing. Use the bell for
              30 minutes of quiet.
            </p>
          </div>
        ) : (
          <>
            <p className="pick-intro">
              {welcome
                ? 'Pick your desktop companion. You can switch anytime.'
                : 'Pick a look for Meg and her speech bubble.'}
            </p>
            <Cast kind={prefs.kind} choose={(kind) => save({ kind })} disabled={pending} />
            <Row
              icon={Power}
              label="Standby"
              detail="Keep Meg on your desktop when you close the workspace."
              {...bind('enabled')}
            />
            {!welcome && <Row icon={Footprints} label="Roam" {...bind('roam')} />}
            <Row
              icon={Volume2}
              label="Soft chime"
              detail={welcome ? 'Play a sound when Meg speaks.' : ''}
              {...bind('chime')}
            />
            <Lookups value={prefs.lookup} change={(lookup) => save({ lookup })} disabled={pending} />
            {welcome ? (
              <div className="companion-note privacy-note">
                <ShieldCheck />
                <span>Window sharing is off. Choose a window in Standby each time you want Meg to see it.</span>
              </div>
            ) : (
              <button className="share-link" onClick={() => setSharing(true)} disabled={pending}>
                <Monitor />
                <span>Window sharing</span>
                <small>{standby.target ? 'Selected' : 'Off'}</small>
                <ArrowRight />
              </button>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
      </div>
      <footer>
        {welcome ? (
          <>
            <button className="plain" disabled={pending} onClick={dismiss}>
              Skip setup
            </button>
            <button
              className="primary"
              disabled={pending}
              onClick={() =>
                save(
                  {
                    kind: draft.kind,
                    enabled: draft.enabled,
                    chime: draft.chime,
                    lookup: draft.lookup,
                    setupComplete: true,
                  },
                  true,
                )
              }
            >
              Get started <ArrowRight />
            </button>
          </>
        ) : (
          <>
            <button className="plain" onClick={() => api.quit()}>
              Quit Meg
            </button>
            <button className="primary" disabled={pending} onClick={close}>
              Done
            </button>
          </>
        )}
      </footer>
    </Modal>
  );
}

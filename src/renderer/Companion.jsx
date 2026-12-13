import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  Eye,
  EyeOff,
  Pin,
  PinOff,
  Volume2,
  VolumeX,
  X,
  Square,
  BookOpen,
  BellOff,
  BellRing,
} from 'lucide-react';
import { Character } from './Characters';
import { IconButton } from './ui';

const bridge = window.companion;
function chime() {
  const context = new AudioContext();
  for (const [note, delay] of [
    [660, 0],
    [988, 0.085],
  ]) {
    const wave = context.createOscillator(),
      gain = context.createGain();
    const t = context.currentTime + delay;
    wave.frequency.value = note;
    wave.connect(gain).connect(context.destination);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.032, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    wave.start(t);
    wave.stop(t + 0.52);
  }
  setTimeout(() => context.close(), 760);
}

export default function Companion() {
  const [state, setState] = useState({});
  const [motion, setMotion] = useState({});
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const [arrival, setArrival] = useState(false);
  const [closing, setClosing] = useState(false);
  const [saying, setSaying] = useState(false);
  const [text, setText] = useState('');
  const drag = useRef();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const send = bridge.send;
  useEffect(() => {
    let arrive, speak;
    const unsubscribe = bridge.subscribe((event) => {
      if (event.state) {
        document.documentElement.dataset.theme = event.state.theme || 'day';
        setState(event.state);
      }
      if (event.motion) setMotion(event.motion);
      if (event.placement) setPos(event.placement);
      if (event.closing !== undefined) setClosing(event.closing);
      if (event.arrive) {
        setArrival(true);
        arrive = setTimeout(() => setArrival(false), 620);
      }
      if (event.attention) chime();
      // A reply stays in the bubble across state updates. Animate it only
      // on delivery, and end the gesture when paused or put to sleep.
      if (event.speaking !== undefined || event.state?.reply === null) {
        clearTimeout(speak);
        setSaying(!!event.speaking);
        if (event.speaking) speak = setTimeout(() => setSaying(false), 1900);
      }
    });
    send('ready', reduced);
    function key(e) {
      if (e.key === 'Escape') send('hide');
    }
    window.addEventListener('keydown', key);
    return () => {
      unsubscribe();
      clearTimeout(arrive);
      clearTimeout(speak);
      window.removeEventListener('keydown', key);
    };
  }, [reduced, send]);
  function down(e) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.screenX, y: e.screenY };
  }
  function move(e) {
    const origin = drag.current;
    if (origin && !origin.active && Math.hypot(e.screenX - origin.x, e.screenY - origin.y) > 4) {
      origin.active = true;
      send('drag');
    }
  }
  function end(e) {
    if (!drag.current) return;
    if (drag.current.active) send('drop');
    else if (e.type === 'pointerup') send(pos.expanded && !closing ? 'hide' : 'open');
    drag.current = null;
  }
  const phase = motion.mode;
  const mood = state.leaving
    ? 'leave'
    : arrival
      ? 'arrive'
      : phase === 'drag' || phase === 'fling'
        ? phase
        : state.thinking
          ? 'think'
          : saying
            ? 'speak'
            : phase === 'walk'
              ? 'walk'
              : state.frozen
                ? 'sleep'
                : 'idle';
  const { reply, watching, topic, thinking } = state;
  const quiet = !!state.quietUntil;
  const time = quiet && new Date(state.quietUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const title = watching ? (quiet ? 'Quiet until ' + time : 'Watching') : state.target ? 'Paused' : 'On your desktop';
  const hint = watching
    ? state.period
      ? quiet
        ? 'Ask me anything. Automatic comments are off until ' + time + '.'
        : 'Ask about this window. Close this bubble for occasional comments.'
      : 'Ask about this window or select Look now. Automatic comments are off.'
    : state.model
      ? 'Ask me anything. I can’t see your screen.'
      : 'Open Meg and connect a local model to chat.';
  return (
    <div
      className="companion-stage"
      data-kind={state.kind || 'fox'}
      onContextMenu={(e) => {
        e.preventDefault();
        send('menu');
      }}
    >
      <button
        className="creature"
        aria-label="Meg companion"
        style={{ left: pos.left, top: pos.top }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onKeyDown={(e) => {
          if (e.key === 'Enter') send('open');
        }}
        onDoubleClick={() => send('restore')}
      >
        <Character kind={state.kind || 'fox'} {...motion} mood={mood} reduced={reduced} />
      </button>
      {state.target && (
        <button
          className={'watch-badge ' + (watching ? 'active-eye' : '')}
          aria-label={watching ? 'Pause observation' : 'Resume observation'}
          title={watching ? 'Pause observation' : 'Resume observation'}
          style={{ top: pos.top + 72, left: pos.left + 77 }}
          onClick={() => send('pause')}
        >
          {watching ? <Eye /> : <EyeOff />}
        </button>
      )}
      {pos.expanded && (
        <section
          className={'speech ' + (pos.below ? 'below ' : '') + (closing || state.leaving ? 'closing' : '')}
          style={{ '--tail': pos.left + 48 + 'px' }}
          onPointerDown={() => send('engage')}
        >
          <header>
            <strong>Meg</strong>
            <small title={state.target}>
              {title}
              {watching ? ' · ' + state.target : ''}
            </small>
            <IconButton label="Open Meg" onClick={() => send('restore')}>
              <ArrowUpRight />
            </IconButton>
            <IconButton label="Dismiss" onClick={() => send('hide')}>
              <X />
            </IconButton>
          </header>
          <div className="remark" aria-live="polite">
            {topic ? (
              <div>
                Send <b>{topic}</b> to {state.provider} for a lookup?
                <div className="consent">
                  <button className="secondary" onClick={() => send('approve', false)}>
                    Skip
                  </button>
                  <button className="primary" onClick={() => send('approve', true)}>
                    Look up
                  </button>
                </div>
              </div>
            ) : thinking ? (
              <div className="working">
                Thinking
                <i />
                <i />
                <i />
              </div>
            ) : (
              <>
                {reply?.text ||
                  reply?.notice ||
                  (state.hint ? 'Drag to fling me. Double-click to return to your workspace.' : hint)}
                {reply?.link && (
                  <button className="link" onClick={() => send('citation')}>
                    <BookOpen />
                    {reply.topic} · {reply.source}
                  </button>
                )}
                {reply?.consulted && !reply.link && (
                  <small className="lookup-note">Looked up “{reply.consulted.topic}”</small>
                )}
              </>
            )}
          </div>
          <div className="pet-tools">
            {watching && (
              <button className="plain" disabled={thinking} onClick={() => send('look')}>
                <Eye />
                Look now
              </button>
            )}
            {state.target && (
              <button className="plain" onClick={() => send('pause')}>
                {watching ? 'Pause' : 'Resume'}
              </button>
            )}
            {state.target && !!state.period && (
              <IconButton label={quiet ? 'End quiet time' : 'Quiet for 30 minutes'} onClick={() => send('quiet')}>
                {quiet ? <BellRing /> : <BellOff />}
              </IconButton>
            )}
            <IconButton label={state.frozen ? 'Wake' : 'Stay put'} onClick={() => send('hold')}>
              {state.frozen ? <PinOff /> : <Pin />}
            </IconButton>
            <IconButton label={state.chime ? 'Mute chime' : 'Enable chime'} onClick={() => send('chime')}>
              {state.chime ? <Volume2 /> : <VolumeX />}
            </IconButton>
          </div>
          {state.model ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (text.trim() && !thinking) {
                  send('ask', text);
                  setText('');
                }
              }}
            >
              <input
                aria-label="Ask companion"
                value={text}
                maxLength={500}
                onFocus={() => send('engage')}
                placeholder={watching ? 'Ask about this window…' : 'Chat with Meg…'}
                onChange={(e) => setText(e.target.value)}
              />
              {thinking ? (
                <IconButton label="Stop" onClick={() => send('stop')}>
                  <Square />
                </IconButton>
              ) : (
                <button type="submit" className="icon-btn" disabled={!text.trim()} aria-label="Send">
                  <ArrowUp />
                </button>
              )}
            </form>
          ) : (
            <button className="secondary" onClick={() => send('restore')}>
              Open workspace <ArrowUpRight />
            </button>
          )}
        </section>
      )}
    </div>
  );
}

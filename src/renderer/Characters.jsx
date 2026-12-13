import React, { memo, useId, useLayoutEffect, useRef } from 'react';
import Critter, { springs } from './Critter';
import './characters.css';

export const characters = [
  { id: 'fox', name: 'Ember', description: 'A woodland fox' },
  { id: 'bird', name: 'Pip', description: 'A mountain bluebird' },
  { id: 'sprout', name: 'Moss', description: 'A forest spirit' },
  { id: 'spider', name: 'Ink', description: 'A midnight spider' },
];

const palettes = {
  fox: {
    coat: ['#ffc05c', '#f37331', '#bd4428'],
    fur: ['#f28738', '#cf4f2b', '#8b3024'],
    sock: ['#824030', '#49272b'],
    tail: ['#ffbc5a', '#ed612f', '#a73421'],
  },
  bird: {
    coat: ['#69bfcb', '#3575a1', '#203b64'],
    wing: ['#447faa', '#28456a', '#142d4c'],
    bill: ['#ffe182', '#f28c29'],
  },
  sprout: {
    coat: ['#d6ed9e', '#82bf87', '#397969'],
    leaf: ['#9cce65', '#4caa63', '#266961'],
    stem: ['#73af54', '#34775a'],
    arm: ['#a5d681', '#3f8669'],
  },
};

function Paint({ kind, prefix }) {
  const paints = {
    ...palettes[kind],
    cream: ['#fffdf2', '#fff1ce', '#f0ba80'],
    down: ['#fffdf5', '#f5f4e1', '#c3d6c3'],
  };
  return (
    <defs>
      {Object.entries(paints).map(([name, colors]) => (
        <linearGradient key={name} id={prefix + name} x1=".35" y1="0" x2=".62" y2="1">
          {colors.map((color, i) => (
            <stop key={color} offset={i / (colors.length - 1)} stopColor={color} />
          ))}
        </linearGradient>
      ))}
      <radialGradient id={prefix + 'shadow'}>
        <stop stopColor="#1f2632" stopOpacity=".44" />
        <stop offset="1" stopColor="#1f2632" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

const sides = [-1, 1];
function Eyes({ x = 64, y, gap, ink }) {
  return sides.map((side) => (
    <g key={side} transform={`translate(${x + gap * side} ${y})`}>
      <g data-eye="">
        <ellipse rx="4.3" ry="5.6" fill={ink} />
        <circle cx="-1.2" cy="-2.3" r="1.48" fill="#fffdf1" />
        <circle cx="1.6" cy="2.3" r=".8" fill="#fffdf1" opacity=".67" />
      </g>
      <path data-lid="" d="M-4.8 0 Q0 4.4 4.8 0" stroke={ink} strokeWidth="2.4" opacity="0" />
      <ellipse cx={side * 6} cy="7.4" rx="5" ry="2.7" fill="#fa906b" opacity=".55" />
    </g>
  ));
}

function Fox({ paint }) {
  return (
    <>
      <g data-part="tail">
        <path d="M58 93C19 103 5 82 8 60Q10 46 9 40C31 44 41 56 42 71Q43 79 58 80Z" fill={paint('tail')} />
        <path
          d="M8 60Q10 46 9 40C27 44 36 51 40 62Q33 58 28 59L30 64Q20 61 17 64L19 68Q12 67 8 71Q7 66 8 60Z"
          fill={paint('cream')}
        />
        <path d="M10 74Q15 87 34 88L29 85Q37 88 46 84L50 94Q16 98 10 74Z" fill="#9d3726" opacity=".48" />
      </g>
      <path d="M47 85C41 60 97 51 96 83Q96 98 72 98Q49 98 47 85Z" fill={paint('fur')} />
      <path d="M51 71Q64 77 82 69L79 81L81 80Q79 90 67 94Q56 90 53 81L55 82Z" fill={paint('cream')} />
      {[53, 82].map((x) => (
        <g key={x} data-foot="">
          <path
            transform={`translate(${x} 0)`}
            d="M-6 81Q0 78 5 83L6 94Q6 99 0 99Q-10 99 -8 93Z"
            fill={paint('sock')}
          />
        </g>
      ))}
      <g data-part="head">
        {sides.map((side) => (
          <g key={side} transform={`translate(68 0) scale(${side} 1)`}>
            <g data-ear="">
              <path d="M8 30Q25 9 34 10C39 12 39 35 34 46L13 39Z" fill={paint('coat')} />
              <path d="M22 16Q31 8 34 10Q37 12 37 23Q30 19 22 16Z" fill="#683135" />
              <path d="M17 29Q24 20 31 18Q34 24 31 37L28 33L28 36Z" fill="#963e31" />
              <path d="M21 30L29 25L28 29L31 28L30 38Z" fill="#ffb88b" />
            </g>
          </g>
        ))}
        <path
          d="M33 44C37 31 46 23 62 23L59 20Q66 19 71 23L73 21L80 24Q97 27 103 44L109 54L105 53L111 59Q100 67 92 70L95 71Q79 79 68 79Q56 79 41 71L44 70Q34 67 25 59L31 53L27 54Z"
          fill={paint('coat')}
        />
        <path
          d="M25 59Q47 36 68 60Q89 36 111 59Q100 67 92 70L95 71Q79 79 68 79Q56 79 41 71L44 70Q34 67 25 59Z"
          fill={paint('cream')}
        />
        <g data-part="face">
          <Eyes x={68} y={51} gap={18} ink="#351f25" />
          <path d="M44 42Q49 35 55 41Q50 40 44 42ZM92 42Q87 35 81 41Q86 40 92 42Z" fill="#fff1bd" />
          <g transform="translate(68 64)">
            <g data-part="mouth">
              <path d="M-4 0Q0 2 4 0Q3 5 0 5Q-3 5 -4 0Z" fill="#672d2c" />
              <path d="M-2 3Q0 1.5 2 3Q0 6 -2 3Z" fill="#ff9b7c" />
            </g>
            <path d="M-5 -1Q-4 2 0 -1Q4 2 5 -1" stroke="#56262a" strokeWidth="1.5" />
          </g>
          <path d="M63 58Q68 56 73 58Q74 61 68 64Q62 61 63 58Z" fill="#3f2026" />
          <path d="M65 59Q66 58.5 68 58.6" stroke="#c68e76" strokeWidth="1.1" />
        </g>
      </g>
    </>
  );
}

function Bird({ paint }) {
  return (
    <>
      <g data-part="tail">
        <path d="M40 73C22 80 11 64 12 72Q12 81 24 85C18 86 16 89 22 90Q38 95 52 88Z" fill={paint('wing')} />
        <path d="M18 76Q25 81 40 80Q33 86 18 76Z" fill="#4a90a9" />
      </g>
      {[52, 76].map((x) => (
        <g data-foot="" key={x}>
          <path d={`M${x} 88v10l-5 2m5-2l1 3m-1-3l5 2`} stroke="#d67331" strokeWidth="3.8" />
        </g>
      ))}
      <g data-part="head">
        <g data-part="crest">
          <path d="M53 32Q59 19 49 12C44 6 65 9 68 23C77 11 84 17 78 21L73 31Z" fill={paint('coat')} />
          <path d="M54 13Q62 13 66 25" stroke="#a5decb" strokeWidth="2" />
        </g>
        <path d="M25 63Q26 27 60 23C90 19 102 38 103 64Q104 96 64 96Q24 96 25 63Z" fill={paint('coat')} />
        <path
          d="M37 62C36 44 50 35 64 49C78 35 92 44 91 62C96 78 89 94 64 94C39 94 32 78 37 62Z"
          fill={paint('down')}
        />
        <path
          d="M48 75Q51 80 55 75M60 80Q64 85 68 80M73 75Q76 80 80 75"
          stroke="#afc4bc"
          strokeWidth="2.3"
          opacity=".7"
        />
        <g data-part="face">
          <Eyes y={53} gap={15} ink="#183448" />
          <g transform="translate(64 61)">
            <g data-part="mouth">
              <path d="M-7 0L0 7L7 0Z" fill="#ad481e" />
              <path d="M-6 1Q0 11 6 1L1 3Z" fill="#ffac43" />
            </g>
            <path d="M-8 0Q-2 -9 2 -6L8 0Q0 4 -8 0Z" fill={paint('bill')} />
          </g>
        </g>
        {sides.map((side) => (
          <g key={side} transform={`translate(64 0) scale(${side} 1)`}>
            <g data-wing="">
              <path
                d="M31 54C38 44 53 64 48 84Q47 86 44 82Q43 88 40 86Q35 90 31 79Q26 68 31 54Z"
                fill={paint('wing')}
              />
              <path d="M32 54C36 48 46 58 48 71L43 68L42 72L37 68L35 70Q29 65 32 54Z" fill="#64adc2" />
              <path d="M35 55Q41 56 45 65Q40 60 35 61Z" fill="#a7d5d1" />
            </g>
          </g>
        ))}
      </g>
    </>
  );
}

function Sprout({ paint }) {
  return (
    <>
      {[49, 79].map((x) => (
        <ellipse key={x} data-foot="" cx={x} cy="94" rx="8" ry="6.5" fill="#347569" />
      ))}
      <g data-part="head">
        <g data-part="stem">
          <path d="M64 40 Q61 23 68 16" stroke="#44805b" strokeWidth="5" />
          <path d="M63 25Q66 5 96 8Q88 34 63 25Z" fill={paint('leaf')} />
          <path d="M63 25Q80 12 96 8Q75 34 63 25Z" fill="#26765b" opacity=".45" />
          <path d="M63 27Q58 12 35 15Q41 35 63 27Z" fill={paint('stem')} />
          <path d="M63 27L41 18Q50 29 63 27Z" fill="#317759" />
        </g>
        <path d="M24 73C22 43 42 32 64 32C86 32 106 44 104 73Q103 96 64 96Q25 96 24 73Z" fill={paint('coat')} />
        <path
          d="M32 72C29 59 43 46 55 50Q64 55 73 50C85 46 99 59 96 72Q93 90 64 90Q35 90 32 72Z"
          fill={paint('down')}
        />
        <path d="M45 42Q52 37 59 37" stroke="#edffce" opacity=".77" strokeWidth="3.8" />
        <circle cx="40" cy="46" r="2" fill="#e8ffcc" />
        <g data-part="face">
          <Eyes y={65} gap={15} ink="#19443a" />
          <g transform="translate(64 70)">
            <g data-part="mouth">
              <path d="M-5 0Q0 3 5 0Q4 7 0 7Q-4 7 -5 0Z" fill="#285649" />
              <path d="M-3 4Q0 2 3 4Q0 8 -3 4Z" fill="#f2a285" />
            </g>
            <path d="M-4 0Q0 4 4 0" stroke="#19443a" strokeWidth="2" />
          </g>
        </g>
        {sides.map((side) => (
          <g key={side} transform={`translate(64 0) scale(${side} 1)`}>
            <g data-wing="">
              <path d="M36 66Q47 65 48 80C48 88 37 88 34 80Q31 74 36 66Z" fill={paint('arm')} />
              <path d="M39 69Q43 71 44 75" stroke="#d6ed9e" strokeWidth="2" />
            </g>
          </g>
        ))}
        <g transform="translate(89 42)">
          {[0, 72, 144, 216, 288].map((angle) => (
            <ellipse key={angle} cy="-5" rx="3.65" ry="4.8" fill="#fff9d8" transform={`rotate(${angle})`} />
          ))}
          <circle r="4.1" fill="#ffbc34" />
        </g>
      </g>
    </>
  );
}
const drawings = { fox: Fox, bird: Bird, sprout: Sprout };
const Artwork = memo(function Artwork({ kind, svgRef }) {
  const prefix = useId().replace(/:/g, '');
  const paint = (name) => `url(#${prefix}${name})`;
  const Drawing = drawings[kind];
  return (
    <svg
      className="meg-critter"
      ref={svgRef}
      viewBox="0 0 128 112"
      fill="none"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <Paint kind={kind} prefix={prefix} />
      <ellipse data-part="shadow" cx="64" cy="98" rx="44" ry="9" fill={paint('shadow')} />
      <g data-shell="">
        <Drawing paint={paint} />
      </g>
    </svg>
  );
});

const { cos, sin, tanh, hypot } = Math;
const round = (n) => Math.round(n * 1000) / 1000;
const unit = (n) => Math.min(1, Math.max(0, n));
const turn = (angle, x, y) => `rotate(${round(angle)} ${x} ${y})`;
const move = (x, y) => `translate(${round(x)} ${round(y)})`;
const scale = (x, y = x) => `scale(${round(x)} ${round(y)})`;

// Each drawing has its own pivot points. Keep the SVG tree stable while
// the head, eyes, feet and secondary motion follow their own springs.
function rig(svg, kind) {
  const bird = kind === 'bird';
  const fox = kind === 'fox';
  const shell = svg.querySelector('[data-shell]');
  const parts = Object.fromEntries([...svg.querySelectorAll('[data-part]')].map((node) => [node.dataset.part, node]));
  const list = (name) => [...svg.querySelectorAll('[data-' + name + ']')];
  const feet = list('foot'),
    ears = list('ear'),
    wings = list('wing'),
    eyes = list('eye'),
    lids = list('lid');
  const set = (node, value) => node.setAttribute('transform', value);
  let follow = springs();
  let input,
    last,
    start,
    frame,
    timer,
    t = 0,
    step = 0;

  function paint(now) {
    const { vx, vy, mood, lookX, lookY, reduced } = input;
    const dt = reduced || last == null ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    t += dt;
    const age = (now - start) / 1000;
    const sleep = follow('sleep', +(mood === 'sleep'), dt, 12);
    const think = follow('think', +(mood === 'think'), dt, 13);
    const talk = follow('talk', +(mood === 'speak'), dt);
    const carry = follow('carry', +(mood === 'drag'), dt);
    const fling = follow('fling', +(mood === 'fling'), dt);
    const walk = follow('walk', +(mood === 'walk'), dt);
    const fold = follow('fold', +(!reduced && (mood === 'leave' || (mood === 'arrive' && age < 0.06))), dt, 21, 0.73);
    const air = carry + fling;
    const vxLean = follow('vx', reduced ? 0 : tanh(vx / 380), dt, 15);
    const vyLean = follow('vy', reduced ? 0 : tanh(vy / 440), dt, 15);
    const x = follow('x', reduced ? 0 : lookX, dt, 20) * (1 - think) + think * cos(t * 2.8) * 0.65;
    const y = follow('y', reduced ? 0 : lookY, dt, 20) * (1 - think) - think * 0.85;
    step += dt * (9 + unit(hypot(vx, vy) / 200) * 8);
    const stride = sin(step) * walk;
    const hop = stride * stride;
    const breath = sin(t * 2.35);
    const syllable = talk * (0.48 + 0.36 * sin(18 * t) + 0.16 * sin(29 * t));
    const tilt = think * -7 + vxLean * (10 + fling * 10) + stride * 3 + sleep * 4;
    const scaleX = 1 + sleep * (fox ? 0.025 : 0.1) - carry * 0.08 - fling * 0.17;
    const scaleY = 0.966 - sleep * 0.21 + breath * 0.011 + syllable * 0.025 - hop * 0.04 - fling * 0.17 - carry * 0.07;
    const lift = hop * (bird ? 6 : 3) + air * (5 + 2 * vyLean) + fold * 16;
    set(
      shell,
      move(64, 98 - lift) +
        turn(tilt, 0, -40) +
        scale(scaleX * (1 - fold * 0.68), scaleY * (1 - fold * 0.68)) +
        move(-64, -98),
    );
    parts.shadow.setAttribute('opacity', unit(1 - air * 0.75 - fold - hop * 0.3));
    set(parts.head, move(1.45 * x, 1.35 * y + sleep * (fox ? 9 : 3) - syllable) + turn(2.5 * x + sin(t * 1.8), 64, 55));
    set(parts.face, move(2 * x, 2 * y));
    set(parts.mouth, scale(1, 0.23 + 0.85 * syllable + air * 0.62));
    const beat = t % 9;
    const blink =
      reduced || air > 0.1 ? 0 : Math.max(...[2.51, 6.2, 6.52].map((at) => unit(1.42 - Math.abs(beat - at) * 14)));
    for (let i = 0; i < 2; i++) {
      const side = sides[i];
      const open = unit((1 - blink) * (1 - sleep) * (1 - (i ? think * 0.42 : 0)));
      set(eyes[i], scale(1, open));
      lids[i].setAttribute('opacity', unit(1 - open * 3));
      set(feet[i], move(side * stride * 5, -Math.max(0, side * cos(step)) * walk * 5 + 2 * air));
      if (fox) {
        const twitch = Math.pow(Math.max(0, sin(t * 2.55 + side)), 14);
        set(ears[i], turn(sleep * 24 + 8 * twitch + think * side * 15 - 6 * air, 25, 33));
      } else {
        const flap = bird ? 42 + 31 * sin(t * 20) : 46 + sin(t * 10) * 12;
        const swing = -air * flap - 11 * hop - talk * (7 + 12 * sin(t * 6 + side)) - think * (i ? 27 : 0) + sleep * 15;
        set(wings[i], turn(swing, 35, bird ? 56 : 69));
      }
    }
    if (fox) set(parts.tail, turn(sin(t * 2.3) * 5 + sleep * 9 + stride * 8 - air * 9, 48, 85));
    if (bird) {
      set(parts.tail, turn(breath * 4 + hop * 15, 40, 82));
      set(parts.crest, turn(sin(t * 3) * 5 - vxLean * 20 + hop * 12, 64, 26));
    }
    if (parts.stem) set(parts.stem, turn(sin(t * 2.1) * 6 + stride * 10 - vxLean * 18 + sleep * 21, 64, 35));

    if (reduced || (age > 1 && mood === 'sleep')) return;
    const schedule = () => {
      frame = requestAnimationFrame(paint);
    };
    if (mood === 'idle' && age > 0.7) timer = setTimeout(schedule, 68);
    else schedule();
  }
  function stop() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  }
  return {
    stop,
    update(next) {
      if (input?.reduced !== next.reduced || next.reduced) {
        follow = springs();
        last = null;
        t = step = 0;
      }
      const restart = input?.mood !== next.mood || input?.reduced !== next.reduced;
      input = next;
      if (restart) {
        stop();
        start = performance.now();
        paint(start);
      }
    },
  };
}

function Animal({ kind, vx = 0, vy = 0, mood = 'idle', lookX = 0, lookY = 0, reduced = false }) {
  const svg = useRef(null);
  const motion = useRef(null);
  useLayoutEffect(() => {
    motion.current = rig(svg.current, kind);
    return () => motion.current.stop();
  }, [kind]);
  useLayoutEffect(() => {
    motion.current.update({ vx, vy, mood, lookX, lookY, reduced });
  }, [vx, vy, mood, lookX, lookY, reduced]);
  return <Artwork kind={kind} svgRef={svg} />;
}

export function Character({ kind = 'fox', ...props }) {
  if (kind === 'spider') return <Critter {...props} />;
  const selected = Object.hasOwn(drawings, kind) ? kind : 'fox';
  return <Animal key={selected} kind={selected} {...props} />;
}

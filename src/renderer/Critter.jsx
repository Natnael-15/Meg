import React, { memo, useId, useLayoutEffect, useRef } from 'react';
import './critter.css';

const shell =
  'M3 29C3 21 6 8 13 7C18 6 20 15 24 15C28 15 30 6 35 7C42 8 45 21 45 29C45 38 37 41 24 41C11 41 3 38 3 29Z';
const sides = [-1, 1];
const { sin, cos, hypot, PI } = Math;
const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const mix = (a, b, t) => a + (b - a) * t;
const round = (x) => Math.round(x * 100) / 100;
const precise = (x) => Math.round(x * 10000) / 10000;

// Shoulder, knee, toe in the rest pose, measured from the vertical centerline.
// Each side uses its own four-link gait, mirrored in the artwork.
const legs = [
  [21, 48, 43, 30, 57, 43],
  [24, 54, 49, 48, 60, 67],
  [20, 62, 43, 64, 50, 87],
  [14, 67, 32, 75, 29, 98],
].map(([x, y, kx, ky, tx, ty]) => ({ x, y, tx, ty, upper: hypot(kx - x, ky - y), lower: hypot(tx - kx, ty - ky) }));

// The segment paths are drawn along their own local X axis. Their curved
// edges, highlights and taper stay attached to the moving endpoints.
function segment(node, x, y, dx, dy) {
  const a = precise(dx / 24);
  const b = precise(dy / 24);
  const length = hypot(dx, dy) || 1;
  node.setAttribute(
    'transform',
    `matrix(${a} ${b} ${round(-dy / length)} ${round(dx / length)} ${round(x)} ${round(y)})`,
  );
}

function poseLeg(limb, pose) {
  const { side, i, thigh, shin, knee } = limb;
  const { x, y, tx, ty, upper, lower } = legs[i];
  const { fold, drop, slide, walk, phase, air, fling, sleep, leanX, leanY, time, think } = pose;
  const step = phase + (i % 2 ? PI : 0) + (side < 0 ? PI : 0) + i * 0.24;
  // Move the planted foot backwards relative to the traveling body, then
  // lift it on the forward stroke. Shorter hind steps keep the toes apart.
  const stride = -cos(step) * walk * (i < 2 ? 4.4 : 7.6);
  const lift = Math.max(0, sin(step)) * walk;
  const swing = sin(time * 9 + i * 1.42 + side) * air;
  const paw = i === 3 && side === 1 ? think * (0.68 + 0.32 * sin(time * 4)) : 0;
  const open = clamp((1 - fold) * 1.31 - i * 0.1);
  const ax = x + slide * side;
  const ay = y + drop;
  const footX = clamp(
    tx +
      (i - 2) * sleep -
      (6 + i) * air +
      (stride * clamp(leanX * 4, -1, 1) - leanX * (3 + air * 10)) * side +
      swing * 3 +
      fling * (i === 3 ? 8 : 5) -
      paw * 8,
    13,
    61.5,
  );
  const footY = clamp(
    ty +
      (3 - i) * sleep * 4 +
      swing * 4 +
      (3 - i) * air * 4 +
      stride * clamp(leanY * 4, -1, 1) -
      lift * (i < 2 ? 5 : 8) -
      paw * 16 -
      leanY * (4 + air * 10) +
      fling * (i - 1.5) * 5,
    17,
    104,
  );

  // Solve a two-bone triangle from planted toe to moving shoulder. A soft
  // minimum bend keeps the joints from popping through straight on long steps.
  const dx = footX - ax,
    dy = footY - ay;
  const distance = hypot(dx, dy) || 1;
  const along = clamp((upper * upper - lower * lower + distance * distance) / (2 * distance), 3, distance - 2);
  const bend = Math.sqrt(Math.max(9, upper * upper - along * along));
  const kx = mix(ax * 0.63, Math.min(57, ax + (dx * along + dy * bend) / distance), open);
  const ky = mix(ay, ay + (dy * along - dx * bend) / distance, open);
  const fx = mix(ax * 0.5, footX, open);
  const fy = mix(ay, footY, open);
  segment(thigh, ax, ay, kx - ax, ky - ay);
  segment(shin, kx, ky, fx - kx, fy - ky);
  knee.setAttribute('transform', `translate(${round(kx)} ${round(ky)})`);
}

// Substep the springs so a delayed frame doesn't overshoot a pose, especially
// when Chromium throttles a background window.
export function springs() {
  const values = {};
  return (name, goal, dt, frequency = 18, damping = 0.78) => {
    const s = (values[name] ??= { x: goal, v: 0 });
    for (let left = dt; left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      s.v += (frequency * frequency * (goal - s.x) - 2 * damping * frequency * s.v) * step;
      s.x += s.v * step;
    }
    return s.x;
  };
}

function rig(svg) {
  const find = (name) => svg.querySelector(`[data-${name}]`);
  const torso = find('shell'),
    shade = find('shadow'),
    bodyLegs = find('legs');
  const arms = [...svg.querySelectorAll('[data-leg]')].map((node, j) => ({
    side: sides[Math.floor(j / 4)],
    i: j % 4,
    thigh: node.children[0],
    shin: node.children[1],
    knee: node.children[2],
  }));
  const eyes = [...svg.querySelectorAll('[data-eye]')].map((node, i) => ({
    side: sides[i],
    node,
    iris: node.children[0],
    spark: node.querySelector('circle'),
    lid: node.children[1],
  }));
  let input,
    raf,
    timer,
    previous,
    started,
    quiet = false,
    phase = 0,
    time = 0,
    breathingPhase = 0;
  let follow = springs();

  function paint(now) {
    const { vx, vy, lookX, lookY, mood, reduced } = input;
    const dt = previous == null || reduced ? 0 : clamp((now - previous) / 1000, 0, 0.08);
    previous = now;
    time += dt;
    const t = reduced ? 0 : time;
    const age = reduced ? 1 : (now - started) / 1000;
    const walk = follow('walk', +(mood === 'walk'), dt);
    const fling = follow('fling', +(mood === 'fling'), dt);
    const air = follow('air', +(mood === 'drag' || mood === 'fling'), dt);
    const sleep = follow('sleep', +(mood === 'sleep'), dt, 11, 0.82);
    const think = follow('think', +(mood === 'think'), dt, 12);
    const speak = follow('speak', +(mood === 'speak'), dt);
    const leanX = follow('vx', reduced ? 0 : Math.tanh(vx / 400), dt, 16, 0.66);
    const leanY = follow('vy', reduced ? 0 : Math.tanh(vy / 400), dt, 16, 0.66);
    const entering = mood === 'arrive' && !reduced;
    const fold = follow('fold', +(mood === 'leave' || (entering && age < 0.07)), dt, 22, 0.82);
    const launch = entering ? sin(clamp(age / 0.44) * PI) : 0;
    phase += dt * (11 + clamp(hypot(vx, vy) / 220) * 11);
    breathingPhase += dt * (2.3 - sleep * 0.8);
    const breathing = reduced ? 0 : sin(breathingPhase);
    const syllable = speak * (sin(t * 20) + 0.5 * sin(t * 31)) * 0.65;
    const x = follow('lookX', clamp(lookX, -1, 1), dt, 24);
    const y = follow('lookY', clamp(lookY, -1, 1), dt, 24);
    const gazeX = mix(x, 0.76 * cos(t * 3.25), think) * (1 - sleep);
    const gazeY = mix(y, -0.7, think) * (1 - sleep);
    const slide = gazeX * 2 - leanX * 3;
    const drop =
      breathing * 1.05 +
      sleep * 13 +
      air * 2.8 -
      leanY * 3 -
      walk * sin(phase) ** 2 * 2.6 -
      syllable * 2.5 -
      launch * 7;
    const lean =
      gazeX * 3.8 + leanX * (9 + fling * 8) + sin(t * 1.72) * 1.35 + walk * sin(phase) * 4 - think * 7 + sleep * 4;
    const stretch =
      (1 - sleep) * (0.018 * breathing + 0.046 * syllable + 0.06 * walk * sin(phase * 2) + 0.1 * launch) +
      0.095 * air +
      0.1 * (Math.abs(leanY) - Math.abs(leanX)) -
      sleep * 0.24;
    const size = 1.62 * (1 - fold * 0.31);
    torso.setAttribute(
      'transform',
      `translate(${round(64 + slide)} ${round(54 + drop)}) rotate(${round(lean)}) scale(${precise(size * (1 - stretch * 0.53))} ${precise(size * (1 + stretch))}) translate(-24 -24)`,
    );
    shade.setAttribute('opacity', clamp((1 - fold) * (0.71 - 0.58 * air - 0.4 * launch)));
    bodyLegs.setAttribute('opacity', clamp((1 - fold) * 4));

    // Freeze the foot geometry when planted. Only the face and shell breathe.
    const atRest = (mood === 'idle' || mood === 'sleep') && age > 0.85 && Math.abs(leanX) + Math.abs(leanY) < 0.01;
    if (!atRest || !quiet) {
      const pose = { fold, drop, slide, walk, phase, air, fling, sleep, leanX, leanY, time: t, think };
      for (const limb of arms) poseLeg(limb, pose);
    }
    quiet = atRest;
    const blinkTime = t % 11;
    const blink =
      reduced || air > 0.4
        ? 0
        : Math.max(...[2.62, 6.17, 6.44, 10.3].map((at) => clamp(1 - Math.abs(blinkTime - at) * 11)));
    for (const { node, iris, lid, spark, side } of eyes) {
      const open = clamp(
        (1 - sleep) * (1 - blink) * (1 + air * 0.13 + speak * 0.05 - (side === 1 ? 0.42 : 0.06) * think),
        0,
        1.15,
      );
      node.setAttribute(
        'transform',
        `translate(${round(24 + 7.8 * side + gazeX * 2.1)} ${round(26.8 + gazeY * 2)}) rotate(${side * 5})`,
      );
      iris.setAttribute('transform', `scale(1 ${round(open)})`);
      spark.setAttribute('cx', round(-0.5 + gazeX * 0.95));
      spark.setAttribute('cy', round(-3.35 + gazeY * 0.83));
      lid.setAttribute('opacity', round(clamp((0.25 - open) * 5)));
    }
    if (!reduced) {
      const schedule = () => {
        raf = requestAnimationFrame(paint);
      };
      // A change of mood restarts the rig. Stop painting once fully asleep.
      if (atRest && mood === 'sleep') return;
      if (atRest) timer = setTimeout(schedule, 65);
      else schedule();
    }
  }
  function stop() {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
  }
  return {
    update(next) {
      if (!input || input.reduced !== next.reduced || (next.reduced && input.mood !== next.mood)) {
        follow = springs();
        quiet = false;
        previous = null;
      }
      if (!input || input.mood !== next.mood || input.reduced !== next.reduced) {
        stop();
        started = performance.now();
        input = next;
        paint(started);
      } else input = next;
    },
    stop,
  };
}

// A single outlined silhouette and two ember lenses echo the app mark.
// Definitions are instance-local so the desktop pet and its preview can coexist.
const Artwork = memo(function Artwork({ svgRef }) {
  const id = useId().replace(/:/g, '');
  const fill = (name) => `url(#${id}${name})`;
  return (
    <svg ref={svgRef} className="meg-critter" viewBox="0 0 128 112" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id={id + 'shade'}>
          <stop stopColor="#121425" stopOpacity=".48" />
          <stop offset="1" stopColor="#121425" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + 'body'} cx=".38" cy=".18" r=".91">
          <stop stopColor="#4a556f" />
          <stop offset=".27" stopColor="#2d3549" />
          <stop offset=".66" stopColor="#131829" />
          <stop offset=".87" stopColor="#090c18" />
          <stop offset="1" stopColor="#20283c" />
        </radialGradient>
        <linearGradient id={id + 'edge'} x2=".4" y2="1">
          <stop stopColor="#b6cce1" />
          <stop offset=".55" stopColor="#4d5876" />
          <stop offset=".83" stopColor="#282a42" />
          <stop offset="1" stopColor="#8295b5" />
        </linearGradient>
        <linearGradient id={id + 'light'} x2=".3" y2="1">
          <stop stopColor="#e0f4ff" />
          <stop offset=".45" stopColor="#95add4" stopOpacity=".69" />
          <stop offset="1" stopColor="#b6c5f1" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id + 'ink'} x2=".05" y2="1">
          <stop stopColor="#8996b0" />
          <stop offset=".12" stopColor="#414c68" />
          <stop offset=".48" stopColor="#181d30" />
          <stop offset=".9" stopColor="#090b15" />
          <stop offset="1" stopColor="#424a65" />
        </linearGradient>
        <radialGradient id={id + 'joint'} cx=".35" cy=".2" r=".88">
          <stop stopColor="#758ca6" />
          <stop offset=".36" stopColor="#333e58" />
          <stop offset=".8" stopColor="#0f1525" />
          <stop offset="1" stopColor="#090c17" />
        </radialGradient>
        <radialGradient id={id + 'halo'}>
          <stop stopColor="#ff9720" stopOpacity=".78" />
          <stop offset=".55" stopColor="#ff5515" stopOpacity=".32" />
          <stop offset="1" stopColor="#fa4e0b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + 'ember'} x2=".15" y2="1">
          <stop stopColor="#fff49d" />
          <stop offset=".34" stopColor="#ffae44" />
          <stop offset=".75" stopColor="#ff7029" />
          <stop offset="1" stopColor="#ff4617" />
        </linearGradient>
        <g id={id + 'thigh'}>
          <path d="M0 -3.85Q12 -5 24 -2.8V2.9Q15 1.35 0 3.6Z" fill={fill('ink')} />
          <path d="M4 -3.8Q16 -4.8 23 -2.6Q14 -3.8 4 -3.8Z" fill="#a4bfe0" opacity=".58" />
        </g>
        <g id={id + 'shin'}>
          <path d="M0 -3C7 -3.8 17 -3.85 23.9 -.25Q24.3 .25 23.4 .33C15 -.4 7 1.6 0 2.84Z" fill={fill('ink')} />
          <path d="M1 -2.7Q12 -4.4 20 -1.5C15 -2.5 9 -3 1 -2.7Z" fill="#9baed2" opacity=".66" />
        </g>
        <g id={id + 'knee'}>
          <circle r="3.35" fill={fill('joint')} />
          <path d="M-2.7 -.9Q-1.8 -3.35 .75 -2.6Q-1.1 -2.4 -2.7 -.9Z" fill="#bed7f8" />
        </g>
      </defs>
      <ellipse data-shadow="" cx="64" cy="94" rx="53" ry="10" fill={fill('shade')} />
      <g data-legs="">
        {sides.map((side) => (
          <g key={side} transform={`translate(64 0) scale(${side} 1)`}>
            {legs.map((_, i) => (
              <g key={i} data-leg="">
                <use href={'#' + id + 'thigh'} />
                <use href={'#' + id + 'shin'} />
                <use href={'#' + id + 'knee'} />
              </g>
            ))}
          </g>
        ))}
      </g>
      <g data-shell="">
        <path d={shell} fill={fill('body')} stroke={fill('edge')} strokeWidth=".65" />
        <path
          d="M4.65 29C4.95 18 8.55 8.5 13.4 8.25C16.8 8.1 20.2 16.75 23.7 16.75C28.25 16.75 30 8.7 35.2 8.25C38.5 8.3 42.2 16.8 42.6 23.8Q34 14.35 25 18.6Q11.5 14.1 4.65 29Z"
          fill={fill('light')}
          opacity=".28"
        />
        <path
          d="M6.1 24Q8.5 5.9 15.25 9.8Q10.55 9.4 6.1 24ZM28 15Q35.5 2.95 40 14.5Q35.75 6.35 28 15Z"
          fill={fill('light')}
        />
        <path d="M9.2 12.65Q11.55 8.15 14.4 9.5Q12 9.45 9.2 12.65Z" fill="#f3fdff" opacity=".78" />
        <path d="M6 31Q9 42 32.5 39.1Q7.8 40.8 6 31Z" fill="#5d7593" opacity=".62" />
        {sides.map((side) => (
          <g key={side} data-eye="">
            <g>
              <rect x="-3.85" y="-5.95" width="7.7" height="12.3" rx="3.85" fill="#050817" />
              <ellipse rx="7.85" ry="9.45" fill={fill('halo')} />
              <rect x="-3.2" y="-5.75" width="6.4" height="11.5" rx="3.2" fill={fill('ember')} />
              <circle r="1.24" fill="#ffface" />
            </g>
            <path d="M-3.05 0Q-.3 2.3 3.05 0" stroke="#ff873e" strokeWidth="1.65" strokeLinecap="round" />
          </g>
        ))}
      </g>
    </svg>
  );
});

export default function Critter({ vx = 0, vy = 0, mood = 'idle', lookX = 0, lookY = 0, reduced = false }) {
  const svg = useRef(null);
  const motion = useRef(null);
  useLayoutEffect(() => {
    motion.current = rig(svg.current);
    return () => motion.current.stop();
  }, []);
  useLayoutEffect(() => {
    motion.current.update({ vx, vy, mood, lookX, lookY, reduced });
  }, [vx, vy, mood, lookX, lookY, reduced]);
  return <Artwork svgRef={svg} />;
}

import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import mark from './assets/mark.svg';
import './launch.css';

// The ridges are drawn once, then move as layers. Vary tree height and
// spacing deterministically so the silhouette stays still while Meg loads.
function timberline(left, right, slope, scale) {
  const points = ['M', left, Math.round(slope(left)), 'L'];
  for (let x = left; x < right; x += 3 + Math.floor(3 * scale)) {
    const taper = Math.min(1, left ? (x - left) / 240 : (right - x) / 240);
    const y = Math.round(slope(x) + taper * (4 * Math.sin(x / 13) + 2 * Math.sin(x / 5)));
    const h = Math.round(taper * scale * (13 + 28 * (Math.sin(x * 18.37) + 1)));
    const w = Math.max(2, Math.round(h / 5));
    const b = y - Math.round(h * 0.45);
    const branch = Math.round(w * 0.6);
    points.push(x - w, y);
    if (h > 25) points.push(x - branch, b, x - w, b + 3);
    points.push(x, y - h);
    if (h > 25) points.push(x + w, b + 3, x + branch, b);
    points.push(x + w, y);
  }
  return points.join(' ');
}

const Landscape = memo(function Landscape() {
  return (
    <svg className="launch-land" viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="distant" x2="0" y2="1">
          <stop stopColor="var(--far)" />
          <stop offset="1" stopColor="var(--haze)" />
        </linearGradient>
        <linearGradient id="valley" x2="0" y2="1">
          <stop stopColor="var(--blue)" />
          <stop offset="1" stopColor="var(--mist)" />
        </linearGradient>
        <linearGradient id="water" x2="0" y2="1">
          <stop stopColor="var(--reflection)" />
          <stop offset="1" stopColor="var(--water)" />
        </linearGradient>
        <path
          id="pine"
          d="M-3 0L-2-20-24-14-12-27-20-24-10-38-17-35-8-47-15-45-7-58-12-55-4-70-8-67-2-82 0-100 4-80 8-70 5-71 12-58 6-60 16-46 9-48 17-34 12-36 23-23 13-26 25-14 3-20 3 0Z"
        />
      </defs>
      <g className="launch-stars" fill="#fcf2d6">
        {Array.from({ length: 72 }, (_, i) => {
          const x = (9 + i * 311) % 1440,
            y = 20 + ((i * i * 145 + i * 17) % 380);
          if (x > 460 && x < 980 && y > 200) return null;
          return <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.5 : 0.85} />;
        })}
      </g>
      <g className="launch-peaks" fill="url(#distant)">
        <path d="M0 502L76 464 97 470 145 443 170 449 218 425 246 443 267 439 337 485 358 479 435 527 471 521 501 540 518 534 583 565 628 577 692 549 715 555 772 526 822 559 848 553 911 600 971 610 1021 564 1061 575 1092 553 1138 529 1174 486 1193 491 1258 442 1286 466 1303 464 1355 513 1440 445V710H0Z" />
        <path
          fill="var(--snow)"
          d="M145 443L170 449 218 425 246 443 267 439 337 485 358 479 435 527 353 496 363 509 301 482 278 455 274 465 247 448 255 473 230 453 239 474 216 438 191 453 196 440 170 454ZM1138 529L1174 486 1193 491 1258 442 1286 466 1303 464 1355 513 1302 477 1288 482 1261 457 1240 503 1240 475 1219 505 1223 484 1171 524 1186 499Z"
        />
      </g>
      <g className="launch-hills" fill="url(#valley)">
        <path d="M0 456L92 527 181 507 240 534 274 537 324 579 380 551 418 558 476 546 516 580 557 589 634 624 678 604 728 616 865 584 925 606 995 595 1062 542 1118 557 1211 504 1248 525 1273 517 1318 531 1365 506 1440 532V688H0Z" />
        <path fill="var(--mist)" opacity=".48" d="M0 523Q230 536 495 629L476 608 610 642Q850 634 1500 532V688H0Z" />
      </g>
      <g className="launch-shore">
        <path
          fill="var(--ridge)"
          d={timberline(0, 1440, (x) => 647 - 0.000255 * (x - 815) ** 2 + 14 * Math.sin(x / 70), 0.34) + 'V915H0Z'}
        />
        <path fill="url(#water)" d="M0 679 Q345 653 810 672T1440 676V912H0Z" />
        <path
          className="launch-light"
          fill="var(--reflection)"
          d="M785 678H1104L950 683 1078 688 909 692 1083 697 824 701 992 706 868 711 1027 718 919 721 1064 726 848 730 946 736 784 742 902 745 866 750 817 746 688 741 859 736 776 731 911 725 791 720 912 713 777 706 873 699 730 695 882 687Z"
        />
        <path fill="var(--bank)" d={timberline(0, 747, (x) => 565 + x * 0.18, 0.52) + ' L823 704 364 721 116 855H0Z'} />
        <path
          fill="var(--bank)"
          d={timberline(964, 1440, (x) => 733 - (x - 964) * 0.36, 0.68) + ' V836L1262 768 789 746Z'}
        />
      </g>
      <g className="launch-woods" fill="var(--woods)">
        <path
          d={
            timberline(0, 701, (x) => 789 - 0.00032 * (x - 720) ** 2 + Math.sin(x / 106) * 18, 1.12) +
            ' Q1045 814 592 839T702 920H0Z'
          }
        />
        <path
          d={
            timberline(914, 1440, (x) => 822 - 0.00068 * (x - 954) ** 2 + Math.cos(x / 93) * 16, 1.26) +
            ' V912 H814 Q614 863 914 807Z'
          }
        />
        <g fill="var(--pine)">
          <path d="M0 700Q188 728 248 816T608 910H0ZM1440 690Q1336 737 1260 775L979 912H1440Z" />
          <use href="#pine" transform="translate(35 759) scale(2.8)" />
          <use href="#pine" transform="translate(128 795) scale(2)" />
          <use href="#pine" transform="translate(194 875) scale(2.6)" />
          <use href="#pine" transform="translate(282 887) scale(1.4)" />
          <use href="#pine" transform="translate(1403 762) scale(3)" />
          <use href="#pine" transform="translate(1320 800) scale(1.5)" />
          <use href="#pine" transform="translate(1254 843) scale(2.2)" />
          <use href="#pine" transform="translate(1162 880) scale(1.4)" />
        </g>
      </g>
      <g className="launch-flock">
        {[
          [660, 510, 1],
          [712, 525, 0.75],
          [757, 490, 1.3],
          [800, 510, 0.87],
          [833, 530, 0.7],
        ].map(([x, y, k], i) => (
          <g key={x} transform={'translate(' + x + ' ' + y + ') scale(' + k + ')'}>
            <path d="M-14 0Q-7 -5 0 3Q8 -6 15 -2Q8 -3 0 6Q-7 -3 -14 0Z" style={{ animationDelay: -i * 0.13 + 's' }} />
          </g>
        ))}
      </g>
    </svg>
  );
});

export function Launch({ ready, onDone }) {
  const finished = useRef(false);
  const [phase, setPhase] = useState('opening');
  const leaving = ready && phase === 'settled';

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onDone();
  }, [onDone]);

  useEffect(() => {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const skip = () => setPhase('skip');
    const key = (e) => {
      if (['Enter', 'Escape', ' '].includes(e.key)) {
        e.preventDefault();
        skip();
      }
    };
    if (!motion || motion.matches) skip();
    const timer = setTimeout(() => setPhase((last) => (last === 'opening' ? 'settled' : last)), 1550);
    motion?.addEventListener?.('change', skip);
    window.addEventListener('keydown', key);
    return () => {
      clearTimeout(timer);
      motion?.removeEventListener?.('change', skip);
      window.removeEventListener('keydown', key);
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    if (phase === 'skip') finish();
    if (!leaving) return;
    const fallback = setTimeout(finish, 380);
    return () => clearTimeout(fallback);
  }, [ready, leaving, phase, finish]);

  return (
    <button
      type="button"
      className={'meg-launch' + (leaving ? ' is-leaving' : '')}
      aria-label="Skip opening animation"
      onClick={() => setPhase('skip')}
      onAnimationEnd={(e) => {
        if (leaving && e.target === e.currentTarget) finish();
      }}
    >
      <span className="launch-sun" />
      <Landscape />
      <span className="launch-brand">
        <img src={mark} alt="" draggable="false" />
        <span>Meg</span>
      </span>
    </button>
  );
}

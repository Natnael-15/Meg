const PET = { width: 118, height: 104 };
const POP = { width: 348, height: 376 };
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
function layout(pos, area, expanded) {
  const x = clamp(Math.round(pos.x), area.x, area.x + area.width - PET.width);
  const y = clamp(Math.round(pos.y), area.y, area.y + area.height - PET.height);
  if (!expanded) return { bounds: { x, y, ...PET }, left: 0, top: 0, below: false };
  const below = y + PET.height / 2 < area.y + area.height / 2;
  const left = clamp(x - Math.round((POP.width - PET.width) / 2), area.x, area.x + area.width - POP.width);
  const top = clamp(below ? y : y + PET.height - POP.height, area.y, area.y + area.height - POP.height);
  return { bounds: { x: left, y: top, ...POP }, left: x - left, top: below ? 0 : POP.height - PET.height, below };
}
class Stroll {
  constructor(area, now = Date.now()) {
    this.area = area;
    this.x = area.x + area.width - PET.width - 30;
    this.y = area.y + area.height - PET.height - 18;
    this.vx = this.vy = 0;
    this.next = now + 5000;
    this.mode = 'idle';
    this.last = now;
  }
  stop(now = Date.now()) {
    this.mode = 'idle';
    this.vx = this.vy = 0;
    this.next = now + 6000 + Math.random() * 12000;
    this.offset = null;
  }
  dragStart(point, now) {
    this.stop(now);
    this.last = now;
    this.mode = 'drag';
    this.offset = { x: point.x - this.x, y: point.y - this.y };
  }
  dragEnd(now, still) {
    if (this.mode !== 'drag') return;
    if (still || Math.hypot(this.vx, this.vy) < 120) return this.stop(now);
    this.mode = 'fling';
    this.offset = null;
    this.last = now;
  }
  tick({ now, point, area, moving, still = false, hold = false }) {
    const dt = clamp((now - this.last) / 1000, 0.008, 0.05);
    this.last = now;
    if (area) this.area = area;
    const a = this.area;
    const maxX = a.x + a.width - PET.width,
      maxY = a.y + a.height - PET.height;
    if (this.mode === 'walk' && (this.tx < a.x || this.ty < a.y || this.tx > maxX || this.ty > maxY)) this.stop(now);
    const distance = Math.hypot(this.x + PET.width / 2 - point.x, this.y + PET.height / 2 - point.y);
    if (this.mode === 'drag') {
      const x = point.x - this.offset.x,
        y = point.y - this.offset.y;
      this.vx = clamp(0.58 * this.vx + (0.42 * (x - this.x)) / dt, -2200, 2200);
      this.vy = clamp(0.58 * this.vy + (0.42 * (y - this.y)) / dt, -1700, 1700);
      this.x = x;
      this.y = y;
    } else if (this.mode === 'fling' && !still) {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.vx *= Math.exp(-1.85 * dt);
      this.vy += 1500 * dt;
      if (this.x < a.x || this.x > maxX) this.vx *= -0.62;
      if (this.y < a.y || this.y > maxY) {
        this.vy *= -0.46;
        if (this.y > maxY && Math.abs(this.vy) < 50 && Math.abs(this.vx) < 40) this.stop(now);
      }
    } else if (hold || !moving || still || distance < 108) {
      if (this.mode !== 'idle') this.stop(now);
      this.next = Math.max(this.next, now + 1800);
    } else {
      if (this.mode === 'idle' && now >= this.next) {
        // A short walk along a screen edge, leaving the center for the user.
        this.mode = 'walk';
        const edge = this.x - a.x < 80 || maxX - this.x < 80;
        if (edge && Math.random() < 0.52) {
          this.tx = this.x - a.x < 80 ? a.x + 6 : maxX - 6;
          this.ty = this.y < maxY - 220 ? maxY - 8 : Math.max(a.y + 6, this.y - 135 - Math.random() * 200);
        } else {
          const dx =
            (this.x - a.x < 180 ? 1 : maxX - this.x < 180 ? -1 : Math.random() < 0.5 ? -1 : 1) *
            (145 + Math.random() * 290);
          this.tx = clamp(this.x + dx, a.x + 7, maxX - 7);
          this.ty = maxY - 4;
        }
      }
      if (this.mode === 'walk') {
        const dx = this.tx - this.x,
          dy = this.ty - this.y;
        const d = Math.hypot(dx, dy);
        if (d < 1.6) this.stop(now);
        else {
          const pace = Math.min(112, Math.sqrt(450 * d));
          const k = 1 - Math.exp(-12 * dt);
          this.vx += ((pace * dx) / d - this.vx) * k;
          this.vy += ((pace * dy) / d - this.vy) * k;
          this.x += this.vx * dt;
          this.y += this.vy * dt;
        }
      }
    }
    this.x = clamp(this.x, a.x, maxX);
    this.y = clamp(this.y, a.y, maxY);
    return {
      vx: Math.round(this.vx),
      vy: Math.round(this.vy),
      mode: this.mode,
      lookX: clamp((point.x - this.x - 59) / 180, -1, 1),
      lookY: clamp((point.y - this.y - 52) / 180, -1, 1),
    };
  }
}
module.exports = { Stroll, layout, PET, POP };

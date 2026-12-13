// @vitest-environment node
import { createRequire } from 'node:module';
import { afterEach, describe, it, expect, vi } from 'vitest';
const load = createRequire(import.meta.url);
const { createObserver, eligible, sameScene } = load('../../main/observer');
const { Stroll, layout, PET } = load('../../main/roaming');
const { preferences, permission } = load('../../main/companion-preferences');
const area = { x: -1440, y: 20, width: 1440, height: 860 };

describe('desktop motion', () => {
  it('keeps the whole reply in view after a display resize', () => {
    const small = { x: 0, y: 0, width: 1024, height: 600 };
    const popup = layout({ x: 33, y: 270 }, small, true);
    expect(popup.bounds.y).toBeGreaterThanOrEqual(0);
    expect(popup.bounds.y + popup.bounds.height).toBeLessThanOrEqual(600);
    const rig = new Stroll({ x: 0, y: 0, width: 1920, height: 1080 }, 0);
    rig.tick({ now: 6000, point: { x: 0, y: 0 }, moving: true });
    expect(rig.mode).toBe('walk');
    rig.tick({ now: 6040, area: small, point: { x: 0, y: 0 }, moving: true });
    expect(rig.mode).toBe('idle');
  });
  it('keeps the same point under the pet when a bubble opens near any edge', () => {
    for (const x of [-1440, -900, -118])
      for (const y of [20, 200, 640, 776]) {
        const p = layout({ x, y }, area, true);
        expect(p.bounds.x + p.left).toBe(x);
        expect(p.bounds.y + p.top).toBe(y);
        expect(p.bounds.y + p.bounds.height).toBeLessThanOrEqual(880);
        expect(p.bounds.x + p.bounds.width).toBeLessThanOrEqual(0);
        expect(p.bounds.x).toBeGreaterThanOrEqual(-1440);
      }
  });
  it('follows a drag, throws, bounces inside the work area and settles', () => {
    const rig = new Stroll(area, 0);
    rig.dragStart({ x: rig.x + 15, y: rig.y + 15 }, 0);
    for (let i = 1; i <= 8; i++) rig.tick({ now: i * 16, point: { x: -170 - i * 100, y: 730 - i * 15 }, moving: true });
    rig.dragEnd(130, false);
    expect(rig.mode).toBe('fling');
    let bounced = false;
    for (let i = 9; i < 370; i++) {
      rig.tick({ now: i * 16, point: { x: 60, y: 80 }, moving: false });
      if (rig.vx > 0) bounced = true;
      expect(rig.x).toBeGreaterThanOrEqual(area.x);
      expect(rig.y + PET.height).toBeLessThanOrEqual(area.height + area.y);
    }
    expect(bounced).toBe(true);
    expect(rig.mode).toBe('idle');
  });
  it('respects stillness, the cursor, and open controls', () => {
    const r = new Stroll(area, 0);
    const tick = (now, options) => r.tick({ now, point: { x: 0, y: 0 }, moving: true, ...options });
    expect(tick(5500, { still: true }).mode).toBe('idle');
    expect(tick(8800, { hold: true }).mode).toBe('idle');
    expect(tick(13500, { point: { x: r.x + 45, y: r.y + 65 } }).mode).toBe('idle');
    expect(tick(18000, {}).mode).toBe('walk');
  });
});
const chosen = { id: 'window:1', name: 'Game' };
const model = { model: 'tiny', endpoint: 'http://127.0.0.1:1234/v1' };
function fixture(props = {}) {
  vi.useFakeTimers();
  const params = {
    target: chosen,
    config: model,
    options: { period: 90 },
    update: vi.fn(),
    idle: () => true,
    revoke: vi.fn(),
    enumerate: vi.fn(async () => [chosen]),
    capture: vi.fn(async () => Buffer.from([1, 2, 3])),
    preview: () => Buffer.alloc(64, 20),
    vision: vi.fn(async () => ({ text: 'Unique observation' })),
    show: vi.fn(),
    ...props,
  };
  return { ...params, watch: createObserver(params) };
}
afterEach(() => {
  vi.useRealTimers();
});
describe('bounded observation', () => {
  it('never upgrades a legacy approval to unattended access', () => {
    expect(preferences()).toMatchObject({ kind: 'fox', enabled: false, lookup: 'off', setupComplete: false });
    expect(preferences({ kind: 'other', lookup: true, token: 'secret' })).toMatchObject({ kind: 'fox', lookup: 'ask' });
    expect(preferences({ lookup: 'yes' }).lookup).toBe('off');
    expect(preferences({ kind: 'bird', lookup: 'auto', target: 'Inbox' })).not.toHaveProperty('target');
    expect(permission('auto', 'music', false)).toBe('allow');
    expect(permission('auto', 'general', true)).toBe('ask');
    expect(permission('auto', 'general', false)).toBe('off');
    expect(permission('auto', 'other', true)).toBe('off');
  });
  it('skips even the capture step on a private window', async () => {
    const f = fixture({ target: { ...chosen, name: 'Gmail Inbox' } });
    await f.watch.run('Anything interesting?');
    expect(f.capture).not.toHaveBeenCalled();
    expect(f.revoke).toHaveBeenCalledOnce();
    f.watch.stop();
  });
  it('suspends automatic snapshots for half an hour and allows a manual question', async () => {
    const talk = vi.fn(async () => ({ text: 'Catch you later.' }));
    const f = fixture({ talk, options: { lookup: 'auto', period: 45 } });
    await f.watch.run('I’m not in the mood to chat.');
    expect(talk.mock.calls[0][0].lookup).toBe(false);
    await vi.advanceTimersByTimeAsync(900000);
    expect(f.capture).not.toHaveBeenCalled();
    await f.watch.run('One thing, what’s this?');
    expect(f.capture).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(900001);
    expect(f.capture).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(45000);
    expect(f.capture).toHaveBeenCalledTimes(2);
    f.watch.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('backs off after two unanswered comments and resets on interaction', async () => {
    let scene = 0;
    const f = fixture({ preview: () => Buffer.alloc(12, (scene += 20)) });
    await vi.advanceTimersByTimeAsync(190000);
    expect(f.capture).toHaveBeenCalledTimes(2);
    await f.watch.run('How about this?');
    await vi.advanceTimersByTimeAsync(90000);
    expect(f.capture).toHaveBeenCalledTimes(4);
    f.watch.stop();
  });
  it('only asks where needed and limits repeated background lookups', async () => {
    const approveTopic = vi.fn(async () => true);
    const access = [];
    const vision = async ({ approveTopic }) => {
      access.push(await approveTopic('Stardew Valley', 'game'));
      return { text: 'Try the forest farm.' };
    };
    let scene = 0;
    const f = fixture({
      options: { period: 45, lookup: 'auto' },
      preview: () => Buffer.alloc(12, (scene += 20)),
      approveTopic,
      vision,
    });
    await vi.advanceTimersByTimeAsync(51000);
    expect(access).toEqual([true, false]);
    expect(approveTopic).not.toHaveBeenCalled();
    f.watch.stop();
    const g = fixture({ options: { period: 45, lookup: 'ask' }, approveTopic, vision });
    await g.watch.run('What is this game?');
    expect(approveTopic).toHaveBeenCalledExactlyOnceWith('Stardew Valley', 'game');
    g.watch.stop();
  });
  it('requires local inference and explicit selection', async () => {
    expect(eligible({ model: 'x', endpoint: 'https://example.org' })).toBe(false);
    const f = fixture({ target: null });
    await vi.advanceTimersByTimeAsync(300000);
    expect(f.capture).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('never samples on a timer in manual mode or after return', async () => {
    const f = fixture({ options: { period: 0 } });
    await vi.advanceTimersByTimeAsync(300000);
    expect(f.capture).not.toHaveBeenCalled();
    await f.watch.run('What is this?');
    expect(f.vision).toHaveBeenCalledTimes(1);
    expect(f.vision.mock.calls[0][0].jpeg).toEqual(Buffer.alloc(3));
    f.watch.stop();
    await f.watch.run('Again?');
    expect(f.capture).toHaveBeenCalledTimes(1);
  });
  it('skips static frames, including small compression differences', async () => {
    expect(sameScene(Buffer.alloc(12, 10), Buffer.alloc(12, 11))).toBe(true);
    expect(sameScene(Buffer.alloc(12, 10), Buffer.alloc(12, 54))).toBe(false);
    const f = fixture();
    await vi.advanceTimersByTimeAsync(96000);
    expect(f.capture).toHaveBeenCalledTimes(2);
    expect(f.vision).toHaveBeenCalledTimes(1);
    f.watch.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('revokes a switched tab even if the title changed during capture', async () => {
    const enumerate = vi
      .fn()
      .mockResolvedValueOnce([chosen])
      .mockResolvedValue([{ ...chosen, name: 'Inbox' }]);
    const f = fixture({ enumerate });
    await f.watch.run('Which game?');
    expect(f.revoke).toHaveBeenCalledOnce();
    expect(f.vision).not.toHaveBeenCalled();
    f.watch.pause(false);
    await vi.advanceTimersByTimeAsync(200000);
    expect(f.capture).toHaveBeenCalledTimes(1);
  });
  it('rechecks a shared title before a delayed automatic lookup', async () => {
    let title = chosen.name;
    const sent = vi.fn();
    const f = fixture({
      options: { period: 90, lookup: 'auto' },
      enumerate: async () => [{ ...chosen, name: title }],
      vision: async ({ approveTopic }) => {
        title = 'New tab';
        if (await approveTopic('Public game', 'game')) sent();
        return { text: 'Stale reply' };
      },
    });
    await f.watch.run('', true);
    expect(sent).not.toHaveBeenCalled();
    expect(f.revoke).toHaveBeenCalledOnce();
    expect(f.show.mock.calls[0][0].notice).toMatch(/shared window changed/);
    f.watch.stop();
  });
  it('ignores queued replies on pause and serializes model calls', async () => {
    let finish;
    const vision = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const f = fixture({ vision });
    const first = f.watch.run('First');
    await vi.advanceTimersByTimeAsync(1);
    await f.watch.run('Duplicate');
    expect(f.capture).toHaveBeenCalledTimes(1);
    f.watch.pause(true);
    expect(vision.mock.calls[0][0].signal.aborted).toBe(true);
    finish({ text: 'This should never be shown' });
    await first;
    await vi.advanceTimersByTimeAsync(300000);
    expect(f.show).not.toHaveBeenCalled();
    expect(f.capture).toHaveBeenCalledTimes(1);
  });
});

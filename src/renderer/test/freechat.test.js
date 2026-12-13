// @vitest-environment node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const load = createRequire(import.meta.url);
const { openProfile } = load('../../main/profile.js');
const { runTurn } = load('../../main/turn.js');
const sample = path.resolve(__dirname, '../../../sample/Daybreak');

describe('folder and conversation library', () => {
  let base, dir, profile;
  beforeEach(async () => {
    base = await fs.realpath(os.tmpdir());
    dir = await fs.mkdtemp(path.join(base, 'meg-conversations-'));
    profile = await openProfile(dir, sample);
  });
  afterEach(async () => {
    await profile?.flush();
    if (dir && path.dirname(dir) === base && path.basename(dir).startsWith('meg-conversations-')) {
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });

  it('separates standalone conversations, even for a folder named Conversations', async () => {
    const root = path.join(dir, 'Conversations');
    const folder = profile.register(root);
    const standalone = {
      id: 'trip',
      title: 'Packing list',
      updatedAt: 3456,
      messages: [{ role: 'user', text: 'Private chat' }],
    };
    const work = { id: 'trip', title: 'Trip module', messages: [{ role: 'user', text: 'Private code' }] };
    await profile.save('general', { active: 'trip', threads: [standalone], notes: 'Private notes' });
    await profile.save(folder, { threads: [work], notes: 'Work notes' });
    profile.state.active = 'general';
    await profile.persist();
    const reopened = await openProfile(dir, sample);
    expect(reopened.state.active).toBe('general');
    expect(reopened.folders().map((f) => f.id)).toEqual([folder, 'sample']);
    expect(() => reopened.lookup('general')).toThrow();
    expect(await reopened.library()).toEqual([
      { id: folder, name: 'Conversations', root, threads: [{ id: 'trip', title: 'Trip module' }] },
      { id: 'sample', name: 'Daybreak', sample: true, root: reopened.lookup('sample').root, threads: [] },
      {
        id: 'general',
        name: 'Conversations',
        root: '',
        threads: [{ id: 'trip', title: 'Packing list', updatedAt: 3456 }],
      },
    ]);
    expect(await reopened.load(folder)).toEqual({ threads: [work], notes: 'Work notes' });
    expect(await reopened.load('general')).toEqual({ active: 'trip', threads: [standalone], notes: '' });
    expect(await fs.readFile(path.join(dir, 'general.json'), 'utf8')).not.toContain('Private notes');
    await reopened.forget(folder);
    expect((await reopened.library()).map((f) => f.id)).toEqual(['sample', 'general']);
    expect((await reopened.load('general')).threads).toEqual([standalone]);
  });

  it('updates the index after queued renames and deletes', async () => {
    expect((await profile.library()).at(-1).threads).toEqual([]);
    await profile.save('general', { threads: [{ id: '1', title: 'First' }] });
    const pending = profile.save('general', { threads: [{ id: '1', title: 'Renamed' }] });
    expect((await profile.library()).at(-1).threads).toEqual([{ id: '1', title: 'Renamed' }]);
    await pending;
    await profile.save('general', { threads: [] });
    expect((await profile.library()).at(-1).threads).toEqual([]);
  });

  it('still lists other histories if one inactive session is unreadable', async () => {
    const id = profile.register(path.join(dir, 'missing'));
    const file = path.join(dir, id + '.json');
    await fs.writeFile(file, '{');
    await profile.save('general', { threads: [{ id: 'id', title: 'Packing list' }] });
    const groups = await profile.library();
    expect(groups[0]).toMatchObject({ id, threads: [] });
    expect(groups.at(-1).threads).toEqual([{ id: 'id', title: 'Packing list' }]);
    await expect(profile.load(id)).rejects.toThrow(/read/);
    expect(await fs.readFile(file, 'utf8')).toBe('{');
  });

  it('rejects arbitrary paths and does not treat general as a deletable folder', async () => {
    for (const id of ['../general', './projects', 'general.json', 'projects', 'constructor', 'deadbeef']) {
      await expect(profile.save(id, { notes: '', threads: [] })).rejects.toThrow();
      await expect(profile.load(id)).rejects.toThrow();
    }
    await expect(profile.forget('general')).rejects.toThrow();
  });
});

describe('folder-free turns', () => {
  const config = { endpoint: 'http://127.0.0.1:1234/v1', model: 'fixture' };
  const turn = (input = {}, options = {}) =>
    runTurn({
      project: null,
      signal: new AbortController().signal,
      config,
      input: { mode: 'ask', query: 'What else should I bring?', ...input },
      ...options,
    });
  const fetchStub = vi.fn();
  beforeEach(() => {
    fetchStub.mockReset().mockImplementation(() => {
      throw Error('Unexpected network request');
    });
    vi.stubGlobal('fetch', fetchStub);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('streams only the standalone conversation and excludes project grounding', async () => {
    const history = [
      { role: 'user', content: 'Packing for a rainy day.' },
      { role: 'assistant', content: 'Take a coat.' },
    ];
    const events = ['A spare ', 'pair of socks.'].map(
      (content) => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }),
    );
    fetchStub.mockResolvedValueOnce(
      new Response([...events, 'data: [DONE]', ''].join('\n\n'), { headers: { 'content-type': 'text/event-stream' } }),
    );
    const onToken = vi.fn();
    const result = await turn({ history, notes: 'Private notes' }, { onToken });
    expect(result).toEqual({ text: 'A spare pair of socks.', sources: [], snapshot: null });
    expect(onToken.mock.calls.flat()).toEqual(['A spare ', 'pair of socks.']);
    const payload = JSON.parse(fetchStub.mock.calls[0][1].body);
    expect(payload.stream).toBe(true);
    expect(payload.messages[0].content).not.toMatch(/project|source|citation/i);
    expect(payload.messages.slice(1)).toEqual([...history, { role: 'user', content: 'What else should I bring?' }]);
    expect(payload.tools).toBeUndefined();
  });

  it('keeps remote approval per message with no unrelated context', async () => {
    const remote = { endpoint: 'https://models.example.test/v1', model: 'test', apiKey: 'fixture-secret' };
    const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await expect(turn({ notes: 'Private notes' }, { config: remote, confirm })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetchStub).not.toHaveBeenCalled();
    fetchStub.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'An umbrella.' } }] }));
    await turn({ notes: 'Private notes' }, { config: remote, confirm });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(confirm.mock.calls[1][0]).toEqual({
      endpoint: remote.endpoint,
      sources: [],
      messages: [{ role: 'user', content: 'What else should I bring?' }],
    });
    expect(fetchStub.mock.calls[0][1].body).not.toContain('Private notes');
  });

  it('cannot use project commands or pins without a project', async () => {
    for (const mode of ['edit', 'search', 'brief', 'changes', 'handoff'])
      await expect(turn({ mode })).rejects.toThrow(/folder/);
    await expect(turn({ pins: ['notes.md'] })).rejects.toThrow(/folder/);
    await expect(turn({}, { config: {} })).rejects.toThrow(/Connect/);
    await expect(turn({}, { signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchStub).not.toHaveBeenCalled();
  });
});

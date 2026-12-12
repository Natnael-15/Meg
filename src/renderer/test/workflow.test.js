// @vitest-environment node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const load = createRequire(import.meta.url);
const { openProfile } = load('../../main/profile.js');
const { createProject } = load('../../main/project.js');
const { runTurn } = load('../../main/turn.js');
const daybreak = path.resolve(__dirname, '../../../sample/Daybreak');
const journal = 'src/journal.js';
const local = { endpoint: 'http://127.0.0.1:1234/v1', model: 'test' };
const remote = { endpoint: 'https://models.example.test/v1', model: 'test', apiKey: 'test-only-key' };
let base, temp, profileDir, profile, project, folder, fetchStub;

beforeEach(async () => {
  fetchStub = vi.fn(() => {
    throw new Error('Unexpected network request');
  });
  vi.stubGlobal('fetch', fetchStub);
  base = await fs.realpath(os.tmpdir());
  temp = await fs.mkdtemp(path.join(base, 'meg-workflow-'));
  profileDir = path.join(temp, 'profile');
  profile = await openProfile(profileDir, daybreak);
  folder = profile.lookup('sample').root;
  project = await createProject(folder);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  if (temp && path.dirname(temp) === base && path.basename(temp).startsWith('meg-workflow-')) {
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
});

function turn(input, options = {}) {
  return runTurn({ project, signal: new AbortController().signal, input, ...options });
}

function reply(content) {
  return new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
}

describe('local profiles', () => {
  it('persists distinct histories for identically named projects and keeps the user’s sample edits', async () => {
    const left = path.join(temp, 'left', 'App');
    const right = path.join(temp, 'right', 'App');
    await Promise.all([fs.mkdir(left, { recursive: true }), fs.mkdir(right, { recursive: true })]);
    const a = profile.register(left);
    const b = profile.register(right);
    expect(a).not.toBe(b);
    expect(profile.register(left)).toBe(a);
    profile.state.active = a;
    await profile.persist();
    const first = { threads: [{ title: 'First' }], notes: 'Left notes' };
    const second = { threads: [{ title: 'Second' }], notes: 'Right notes' };
    await Promise.all([profile.save(a, first), profile.save(b, second)]);
    await fs.writeFile(path.join(folder, 'notes.md'), 'Sample edit');
    const reopened = await openProfile(profileDir, daybreak);
    expect(reopened.state.active).toBe(a);
    expect(await reopened.load(a)).toEqual(first);
    expect(await reopened.load(b)).toEqual(second);
    expect(await reopened.load('sample')).toEqual({ threads: [], notes: '' });
    expect(await fs.readFile(path.join(reopened.lookup('sample').root, 'notes.md'), 'utf8')).toBe('Sample edit');
    expect(await fs.readFile(path.join(daybreak, 'notes.md'), 'utf8')).not.toBe('Sample edit');
    await expect(reopened.forget(a)).rejects.toThrow();
    await expect(reopened.forget('sample')).rejects.toThrow();
    await expect(reopened.load('../projects')).rejects.toThrow();
  });

  it('never recreates forgotten history from a late autosave or removes the original files', async () => {
    const original = path.join(temp, 'Project');
    await fs.mkdir(original);
    await fs.writeFile(path.join(original, 'file.txt'), 'Original');
    const id = profile.register(original);
    await profile.persist();
    await profile.save(id, { threads: [], notes: 'Private notes' });
    const autosave = async () => profile.save(id, { threads: [], notes: 'Late private notes' });
    const [removed] = await Promise.allSettled([profile.forget(id), autosave()]);
    expect(removed.status).toBe('fulfilled');
    await profile.flush();
    expect(await fs.readdir(profileDir)).not.toContain(`${id}.json`);
    const reopened = await openProfile(profileDir, daybreak);
    await expect(reopened.load(id)).rejects.toThrow();
    expect(await fs.readFile(path.join(original, 'file.txt'), 'utf8')).toBe('Original');
  });

  it('refuses to overwrite a corrupt session on load', async () => {
    const sessionFile = path.join(profileDir, 'sample.json');
    await fs.writeFile(sessionFile, '{"threads":[');
    await expect(profile.load('sample')).rejects.toThrow(/read/);
    expect(await fs.readFile(sessionFile, 'utf8')).toBe('{"threads":[');
  });
});

describe('project turns', () => {
  it('runs all offline tools on the bundled project and resolves every source back to its original lines', async () => {
    const confirm = vi.fn();
    for (const mode of ['brief', 'search', 'changes', 'handoff']) {
      const result = await turn(
        { mode, query: 'searchEntries', pins: [journal], notes: 'Check spacing' },
        { config: remote, confirm },
      );
      expect(result.sources.length).toBeGreaterThan(0);
      if (mode === 'search') expect(result.sources[0].path).toBe(journal);
      if (mode === 'handoff') expect(result.text).toContain('Check spacing');
      for (const [index, source] of result.sources.entries()) {
        const { text } = await project.read(source.path);
        expect(result.text).toContain(`[${index + 1}]`);
        expect(
          text
            .split(/\r?\n/)
            .slice(source.line - 1)
            .join('\n')
            .startsWith(source.text),
        ).toBe(true);
      }
    }
    expect(confirm).not.toHaveBeenCalled();
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it('requests a fresh decision before each remote send and excludes ignored files and absolute paths', async () => {
    await fs.writeFile(path.join(folder, '.env'), 'searchEntries=PRIVATE_VALUE');
    await fs.writeFile(path.join(folder, '.gitignore'), 'draft.md\n');
    await fs.writeFile(path.join(folder, 'draft.md'), 'searchEntries PRIVATE_DRAFT');
    const history = Array.from({ length: 8 }, (_, n) => ({ role: n % 2 ? 'assistant' : 'user', content: `turn ${n}` }));
    const input = {
      mode: 'ask',
      query: 'Explain searchEntries',
      pins: [journal, '.env', 'draft.md'],
      notes: 'My note',
      history,
    };
    const confirm = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await expect(turn(input, { config: remote, confirm })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchStub).not.toHaveBeenCalled();
    fetchStub.mockResolvedValueOnce(reply('Search checks places and notes [1].'));
    const result = await turn(input, { config: remote, confirm });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    const [approved] = confirm.mock.calls[1];
    expect(approved.sources[0].path).toBe(journal);
    expect(approved.sources).toEqual(result.sources);
    expect(approved.messages).toEqual([...history.slice(-6), { role: 'user', content: input.query }]);
    expect(approved.summary).toContain('My note');
    expect(JSON.stringify(approved)).not.toContain(remote.apiKey);
    const payload = JSON.parse(fetchStub.mock.calls[0][1].body);
    const prompt = payload.messages.at(-1).content;
    expect(prompt).toContain(approved.summary);
    for (const source of approved.sources) expect(prompt).toContain(source.text);
    expect(prompt).not.toContain(folder);
    expect(prompt).not.toContain('PRIVATE_VALUE');
    expect(prompt).not.toContain('PRIVATE_DRAFT');
  });

  it('previews an edit against the pinned file, applies it on request and restores the exact original bytes', async () => {
    const file = path.join(folder, journal);
    const before = await fs.readFile(file);
    const revised = before.toString().replace('query.toLowerCase()', 'query.trim().toLowerCase()');
    fetchStub.mockResolvedValueOnce(reply(`<meg-file>\n${revised.trimEnd()}\n</meg-file>`));
    const result = await turn({ mode: 'edit', query: 'Trim the search query', pins: [journal] }, { config: local });
    expect(result.sources).toEqual([{ path: journal, line: 1, text: before.toString() }]);
    expect(result.proposal).toMatchObject({ path: journal, added: 1, removed: 1 });
    expect(await fs.readFile(file)).toEqual(before);
    await project.apply(result.proposal.id);
    expect(await fs.readFile(file, 'utf8')).toBe(revised);
    await project.undo(result.proposal.id);
    expect(await fs.readFile(file)).toEqual(before);
  });

  it('rejects a model suggestion when another editor saved the file during generation', async () => {
    const file = path.join(folder, journal);
    fetchStub.mockImplementationOnce(async () => {
      await fs.writeFile(file, 'Latest changes');
      return reply('<meg-file>\nStale version\n</meg-file>');
    });
    const input = { mode: 'edit', query: 'Revise', pins: [journal] };
    await expect(turn(input, { config: local })).rejects.toThrow(/changed/);
    expect(await fs.readFile(file, 'utf8')).toBe('Latest changes');
  });

  it('blocks ambiguous or inaccessible edit targets before contacting a model', async () => {
    await profile.persist();
    await fs.writeFile(path.join(folder, 'large.txt'), 'A'.repeat(16001));
    for (const pins of [[], [journal, 'notes.md'], ['../projects.json'], ['large.txt']]) {
      await expect(turn({ mode: 'edit', query: 'Revise', pins }, { config: local })).rejects.toThrow();
    }
    expect(fetchStub).not.toHaveBeenCalled();
  });
});

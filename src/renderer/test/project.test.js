// @vitest-environment node

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const { createProject } = createRequire(import.meta.url)('../../main/project.js');
let temp;
let root;

async function put(file, text) {
  const full = path.join(root, file);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, text);
  return full;
}

beforeEach(async () => {
  temp = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'meg-project-'));
  root = path.join(temp, 'Atlas');
  await fs.mkdir(root);
});

afterEach(async () => {
  if (path.dirname(temp) === (await fs.realpath(os.tmpdir())) && path.basename(temp).startsWith('meg-project-')) {
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
});

describe('project files', () => {
  it('refreshes real metadata and handles a missing or half-edited package manifest', async () => {
    const project = await createProject(root);
    expect(await project.snapshot()).toMatchObject({
      name: 'Atlas',
      root,
      files: [],
      truncated: false,
      branch: null,
      changes: [],
      commits: [],
      scripts: {},
      description: '',
    });
    await put('README.md', '# Atlas\n\nMap all the stars.\n');
    await put('package.json', '{');
    expect((await project.snapshot()).description).toBe('Map all the stars.');
    await put(
      'package.json',
      JSON.stringify({
        description: 'An atlas',
        scripts: { test: 'node --test', bad: { x: 'oops' } },
      }),
    );
    await put('src/alpha.ts', 'λ\n');
    expect(await project.snapshot()).toMatchObject({
      scripts: { test: 'node --test' },
      description: 'An atlas',
      files: expect.arrayContaining([{ path: 'src/alpha.ts', size: 3 }]),
    });
  });

  it('excludes nested ignores, generated files, credential paths, links and binary data', async () => {
    await put('.gitignore', 'scratch/\n*.private\n*.txt\n!important.txt\n');
    await put('src/.gitignore', 'ignored.js\n!visible.txt\n');
    await put('src/visible.txt', 'included');
    await put('important.txt', 'included');
    for (const file of [
      'src/ignored.js',
      'scratch/task.js',
      'src/temp.private',
      'notes.txt',
      'node_modules/orbit/code.js',
      '.env.local',
      'service-account.json',
      'keys/private.key',
      '.git/config',
      'credentials.json',
      'assets/binary',
      'malformed',
    ]) {
      await put(file, file === 'malformed' ? Buffer.from([0xfe, 0x80]) : file === 'assets/binary' ? 'a\0b' : 'hidden');
    }
    const outside = path.join(temp, 'other');
    await fs.mkdir(outside);
    await fs.writeFile(path.join(outside, 'test.js'), 'hidden');
    await fs.symlink(outside, path.join(root, 'linked'), 'junction');
    await fs.link(path.join(outside, 'test.js'), path.join(root, 'hardlink.js'));
    const project = await createProject(root);
    expect((await project.snapshot()).files.map((file) => file.path).sort()).toEqual([
      '.gitignore',
      'important.txt',
      'src/.gitignore',
      'src/visible.txt',
    ]);
    expect(await project.search('hidden')).toEqual([]);
    for (const file of [
      '../other/test.js',
      path.join(outside, 'test.js'),
      'linked/test.js',
      'hardlink.js',
      'src\\visible.txt',
      'src/../important.txt',
      '.git/config',
      'important.txt:stream',
      'notes.txt',
    ]) {
      await expect(project.read(file)).rejects.toThrow();
    }
    await expect(createProject(path.join(root, 'linked'))).rejects.toThrow();
  });

  it('reports oversized files without returning truncated editable content', async () => {
    await put('too-big.txt', 'a'.repeat(256 * 1024 + 1));
    await put('ok.txt', 'ok');
    const project = await createProject(root);
    expect(await project.snapshot()).toMatchObject({ truncated: true, files: [{ path: 'ok.txt', size: 2 }] });
    await expect(project.read('too-big.txt')).rejects.toThrow();
  });

  it('ranks exact lines ahead of keyword and path hits and respects new ignore rules', async () => {
    await put('src/memo.js', 'start\nconst cache = createCache();\nupdate cache policy\n');
    await put('cache policy.md', 'Project cache\n');
    await put('src/search.js', 'const policy = cache.options');
    const project = await createProject(root);
    expect(await project.search('   ')).toEqual([]);
    expect((await project.search('cache POLICY'))[0]).toEqual({
      path: 'src/memo.js',
      line: 3,
      text: 'update cache policy',
    });
    expect(await project.search('Where is the cache created?')).toContainEqual({
      path: 'src/memo.js',
      line: 2,
      text: 'const cache = createCache();',
    });
    await put('src/.gitignore', 'memo.js');
    await expect(project.read('src/memo.js')).rejects.toThrow(/ignored/);
    expect(await project.search('createCache')).toEqual([]);
  });

  it('finds relevant declarations in natural-language questions', async () => {
    await put('index.js', 'import { saveEntry, loadEntries } from "./journal.js";');
    await put('journal.js', 'export function loadEntries() {}\nexport function saveEntry() {}');
    const project = await createProject(root);
    expect((await project.search('How does the journal save entries?'))[0]).toMatchObject({
      path: 'journal.js',
      line: 2,
    });
  });
});

describe('reviewable edits', () => {
  it('returns per-line evidence, writes only on apply and undoes exactly once with BOM and CRLF intact', async () => {
    const original = '\uFEFFstart\r\nold\r\nend\r\n';
    const target = await put('src/file.ts', original);
    const project = await createProject(root);
    const file = await project.read('src/file.ts');
    expect(file.text).toBe(original);
    const proposal = await project.propose(file.path, file.hash, 'start\nnew\nsecond\nend\n');
    expect(proposal).toMatchObject({
      path: file.path,
      added: 2,
      removed: 1,
      hunks: [
        { type: 'same', text: '\uFEFFstart' },
        { type: 'remove', text: 'old' },
        { type: 'add', text: 'new' },
        { type: 'add', text: 'second' },
        { type: 'same', text: 'end' },
      ],
    });
    expect(await fs.readFile(target, 'utf8')).toBe(original);
    const applied = await project.apply(proposal.id);
    expect(applied.hash).not.toBe(file.hash);
    expect(await fs.readFile(target, 'utf8')).toBe('\uFEFFstart\r\nnew\r\nsecond\r\nend\r\n');
    await expect(project.apply(proposal.id)).rejects.toThrow();
    expect((await project.undo(proposal.id)).hash).toBe(file.hash);
    expect(await fs.readFile(target, 'utf8')).toBe(original);
    await expect(project.undo(proposal.id)).rejects.toThrow();
    expect(await fs.readdir(path.dirname(target))).toEqual(['file.ts']);
  });

  it('rejects stale, invalid, cross-session or already rejected proposals', async () => {
    const target = await put('main.js', 'first');
    const project = await createProject(root);
    const { hash } = await project.read('main.js');
    for (const text of ['first', 'x\0y', '\ud800', '\u0001', 'a'.repeat(256 * 1024 + 1)]) {
      await expect(project.propose('main.js', hash, text)).rejects.toThrow();
    }
    const denied = await project.propose('main.js', hash, 'second');
    await expect((await createProject(root)).apply(denied.id)).rejects.toThrow();
    await project.reject(denied.id);
    await expect(project.apply(denied.id)).rejects.toThrow();
    const stale = await project.propose('main.js', hash, 'second');
    await fs.writeFile(target, 'other editor');
    await expect(project.propose('main.js', hash, 'third')).rejects.toThrow(/changed/);
    await expect(project.apply(stale.id)).rejects.toThrow(/changed/);
    expect(await fs.readFile(target, 'utf8')).toBe('other editor');
  });

  it('serializes simultaneous proposals and refuses undo after an external edit', async () => {
    const target = await put('story.md', 'first');
    const project = await createProject(root);
    const { hash } = await project.read('story.md');
    const first = await project.propose('story.md', hash, 'second');
    const other = await project.propose('story.md', hash, 'third');
    const results = await Promise.allSettled([project.apply(first.id), project.apply(other.id)]);
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected']);
    expect(await fs.readFile(target, 'utf8')).toBe('second');
    await fs.writeFile(target, 'manual edit');
    await expect(project.undo(first.id)).rejects.toThrow(/changed/);
    expect(await fs.readFile(target, 'utf8')).toBe('manual edit');
  });

  it('blocks a directory swapped for a junction after review', async () => {
    await put('src/main.js', 'same');
    const project = await createProject(root);
    const file = await project.read('src/main.js');
    const proposal = await project.propose(file.path, file.hash, 'edited');
    const outside = path.join(temp, 'outside');
    await fs.rename(path.join(root, 'src'), outside);
    await fs.symlink(outside, path.join(root, 'src'), 'junction');
    await expect(project.apply(proposal.id)).rejects.toThrow();
    await expect(project.read('src/main.js')).rejects.toThrow();
    expect(await fs.readFile(path.join(outside, 'main.js'), 'utf8')).toBe('same');
  });
});

describe('read-only Git snapshot', () => {
  function git(...args) {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
    return execFileSync('git', ['-c', 'user.name=Meg', '-c', 'user.email=meg@example.test', ...args], {
      cwd: root,
      env: { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '' },
      windowsHide: true,
      encoding: 'utf8',
    });
  }

  it('handles paths literally, preserves status columns, and leaves the index unchanged', async () => {
    git('init', '-q', '-b', 'main');
    await put('a [1].js', 'one\n');
    await put('delete.md', 'removed');
    await put('staged.md', 'original');
    await put('.gitattributes', '*.md filter=custom');
    await put('.env', 'sensitive');
    git('add', '.');
    git('commit', '-q', '-m', 'First | commit');
    git('config', 'diff.external', 'nonexistent-external-diff');
    await put('a [1].js', 'two\n');
    await put('new & untracked.md', 'hello');
    await put('staged.md', 'edited');
    await put('added.md', 'added');
    await put('.env', 'private');
    await fs.unlink(path.join(root, 'delete.md'));
    git('add', 'staged.md', 'added.md');
    git('config', 'filter.custom.clean', 'nonexistent-clean-helper');
    git('config', 'filter.custom.required', 'true');
    const index = await fs.readFile(path.join(root, '.git', 'index'));
    const project = await createProject(root);
    const snapshot = await project.snapshot();
    expect(snapshot.branch).toBe('main');
    expect(snapshot.commits[0]).toMatchObject({
      subject: 'First | commit',
      hash: expect.stringMatching(/^[a-f0-9]+$/),
      date: expect.stringContaining('T'),
    });
    expect(snapshot.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'a [1].js', status: 'M', diff: expect.stringContaining('+two') }),
        expect.objectContaining({ path: 'staged.md', status: 'M', diff: expect.stringContaining('+edited') }),
        expect.objectContaining({ path: 'added.md', status: 'A' }),
        expect.objectContaining({ path: 'delete.md', status: 'D' }),
        expect.objectContaining({ path: 'new & untracked.md', status: '?', diff: expect.stringContaining('+hello') }),
      ]),
    );
    expect(snapshot.changes).toHaveLength(5);
    expect(await fs.readFile(path.join(root, '.git', 'index'))).toEqual(index);
  });

  it('works before the first commit', async () => {
    git('init', '-q', '-b', 'new-branch');
    await put('index.js', 'hello');
    git('add', 'index.js');
    const project = await createProject(root);
    expect(await project.snapshot()).toMatchObject({
      branch: 'new-branch',
      commits: [],
      changes: [{ path: 'index.js', status: 'A', diff: expect.stringContaining('+hello') }],
    });
  });
});

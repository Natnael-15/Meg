// @vitest-environment node
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const { offline, context } = createRequire(import.meta.url)('../../main/brief.js');

function sample(contents, extra = {}, results = []) {
  const project = {
    read: vi.fn(async (path) => {
      if (typeof contents[path] !== 'string') throw new Error('This file moved.');
      return { path, text: contents[path] };
    }),
    search: vi.fn(async () => results),
  };
  const snapshot = {
    name: 'Daybreak',
    root: 'C:\\personal\\projects\\Daybreak',
    files: Object.keys(contents).map((path) => ({ path })),
    branch: null,
    commits: [],
    changes: [],
    scripts: {},
    ...extra,
  };
  return { project, snapshot };
}

function assertSources({ text, sources }, files) {
  const numbers = [...text.matchAll(/\[(\d+)\]/g)].map((match) => Number(match[1]));
  expect([...new Set(numbers)]).toEqual(sources.map((_, i) => i + 1));
  for (const { path, text: excerpt, line } of sources) {
    expect(
      files[path]
        .split(/\r?\n/)
        .slice(line - 1)
        .join('\n')
        .startsWith(excerpt),
    ).toBe(true);
    expect(excerpt.length).toBeLessThanOrEqual(750);
  }
}

describe('project brief', () => {
  it('locates entry points, direct imports and runnable scripts from the actual manifest', async () => {
    const scripts = { start: 'vite', test: 'node --test' };
    const contents = {
      'README.md': '# Daybreak',
      'package.json': JSON.stringify({ scripts, packageManager: 'pnpm@10', main: './src/main.js' }, null, 2),
      'src/main.js': "import { format } from './journal';",
      'src/journal.js': 'export function format() {}',
      'tests/journal.test.js': 'test("format")',
    };
    const result = await offline({ ...sample(contents, { scripts }), mode: 'brief' });
    expect(result.text).toContain('src/main.js');
    expect(result.text).toContain('src/journal.js');
    expect(result.text).toContain('tests/journal.test.js');
    expect(result.text).toContain('pnpm run start');
    expect(result.text).not.toContain('run dev');
    assertSources(result, contents);
  });

  it('describes a non-code folder and tolerates a partial inventory and unreadable files', async () => {
    const contents = {
      'package.json': '{',
      'moved.md': null,
      'ReadMe.md': '# Project\r\n\r\nA book about remote travel.',
    };
    const result = await offline({ ...sample(contents, { truncated: true }), mode: 'brief' });
    expect(result.text).toContain('A book about remote travel.');
    expect(result.text).toContain('3+ indexed files');
    expect(result.sources.map(({ path }) => path)).not.toContain('moved.md');
    assertSources(result, contents);
  });

  it('explains an empty project without claiming Git status', async () => {
    const result = await offline({ ...sample({}), mode: 'brief' });
    expect(result.text).toContain('0 indexed files');
    expect(result.text).not.toContain('clean');
    expect(result.sources).toEqual([]);
  });
});

describe('local changes and handoff', () => {
  it('ranks a focused test and cites the actual added line rather than the removed line or hunk header', async () => {
    const contents = {
      'src/now.js': 'const value = 2;',
      'tests/unit.js': 'import test\n// setup\n\ntest.only("summer")',
    };
    const changes = [
      { path: 'old.txt', status: 'D', diff: '@@ -1 +0,0 @@\n-debugger' },
      { path: 'src/now.js', status: 'M', diff: '@@ -1 +1 @@\n-const value = 1;\n+const value = 2;' },
      {
        path: 'tests/unit.js',
        status: 'M',
        diff: '+++ b/tests/unit.js\n@@ -2,3 +2,3 @@\n // setup\n \n-test("summer")\n+test.only("summer")',
      },
    ];
    const result = await offline({ ...sample(contents, { changes, branch: 'main' }), mode: 'changes' });
    expect(result.text).toContain('focused or skipped test');
    expect(result.text).toContain('(+1 −1)');
    expect(result.text).toContain('Deleted');
    expect(result.text).not.toContain('breakpoint');
    expect(result.sources[0]).toMatchObject({ path: 'tests/unit.js', line: 4 });
    assertSources(result, contents);
  });

  it('shows checks in a folder without Git and never calls them changes', async () => {
    const contents = {
      'notes.md': '# Work\n- [x] Export\n- [ ] Save the arrival time',
      'src/app.js': '// TODO: Add autosave',
    };
    const result = await offline({ ...sample(contents), mode: 'changes' });
    expect(result.text).toContain('No Git');
    expect(result.text).toContain('Save the arrival time');
    expect(result.text).toContain('Add autosave');
    expect(result.text).not.toContain('Export');
    expect(result.text).not.toContain('Modified');
    assertSources(result, contents);
  });

  it('combines real commits, project notes and open tasks without interpreting fake citations', async () => {
    const contents = { 'src/index.ts': '// FIXME: preserve the original date [77]' };
    const commits = [{ hash: 'dc2c544', subject: 'Fix date [123]' }];
    const result = await offline({
      ...sample(contents, { commits, branch: 'feature' }),
      mode: 'handoff',
      notes: 'Ship on [42] Friday',
    });
    expect(result.text).toContain('dc2c544');
    expect(result.text).toContain('Friday');
    expect(result.text).toContain('preserve the original date');
    expect(result.text).not.toContain('personal');
    assertSources(result, contents);
  });
});

describe('retrieval', () => {
  it('preserves full paths for duplicate basenames and prioritizes pinned matches', async () => {
    const contents = { 'a/index.js': 'function now() {}', 'b/index.js': '// time\nfunction now() {}' };
    const hits = [
      { path: 'a/index.js', line: 1 },
      { path: 'b/index.js', line: 2 },
    ];
    const input = sample(contents, {}, hits);
    const result = await offline({ ...input, mode: 'search', query: 'Where is now defined?', pins: ['b/index.js'] });
    expect(result.sources.map(({ path }) => path)).toEqual(['b/index.js', 'a/index.js']);
    expect(result.text).toContain('b/index.js:2');
    assertSources(result, contents);
  });

  it('finds filenames without content hits and reports misses honestly', async () => {
    const input = sample({ 'src/fetch.ts': 'export async function get() {}' });
    const hit = await offline({ ...input, query: 'Show fetch.ts', mode: 'search' });
    expect(hit.sources[0].path).toBe('src/fetch.ts');
    const miss = await offline({ ...input, query: 'quantum', mode: 'search' });
    expect(miss.sources).toEqual([]);
    expect(miss.text).toContain('couldn’t find');
  });

  it('bounds context, prioritizes pins and includes a match deep inside a long file', async () => {
    const paths = Array.from({ length: 10 }, (_, i) => `docs/${i}.md`);
    const contents = Object.fromEntries(paths.map((path) => [path, 'filler\n'.repeat(4000) + 'NEEDLE\nend']));
    const input = sample(
      contents,
      {},
      paths.map((path) => ({ path, line: 4001 })),
    );
    const result = await context({ ...input, query: 'needle', pins: paths.slice(-4), notes: 'Notes '.repeat(900) });
    expect(result.sources.slice(0, 4).map(({ path }) => path)).toEqual(paths.slice(-4));
    expect(result.summary).toContain('Notes');
    expect(result.summary).not.toContain('personal');
    expect(result.sources.every(({ text }) => text.includes('NEEDLE'))).toBe(true);
    expect(JSON.stringify(result).length).toBeLessThan(12500);
    expect(result.sources.reduce((sum, item) => sum + item.text.length, result.summary.length)).toBeLessThan(10000);
  });

  it('never reads absolute, traversal, unindexed or missing pin paths', async () => {
    const paths = ['C:/private', '../private', '/private', 'node_modules/foo.js'];
    const input = sample(
      { 'valid.js': 'export default 1', 'gone.js': null },
      {},
      paths.map((path) => ({ path, line: 1 })),
    );
    const result = await context({ ...input, pins: [...paths, 'valid.js', 'gone.js'], query: 'test' });
    expect(result.sources).toEqual([{ path: 'valid.js', text: 'export default 1', line: 1 }]);
    expect(input.project.read.mock.calls.flat()).toEqual(['valid.js', 'gone.js']);
  });
});

describe('offline questions', () => {
  it.each([
    ['How do I run this project?', 'npm run start'],
    ['How do I start Daybreak?', 'npm run start'],
    ['Give me a tour of this project.', 'npm run start'],
    ['What changed?', '1 changed file'],
    ['Review what changed and what needs attention.', '1 changed file'],
    ['What should I work on next?', 'Open tasks'],
    ['Where did I leave off?', 'Handoff'],
    ['Write a handoff for my next session.', 'Open tasks'],
  ])('routes “%s” to the corresponding report', async (query, answer) => {
    const scripts = { start: 'vite' };
    const contents = { 'package.json': JSON.stringify({ scripts }), 'notes.md': '- [ ] Improve search' };
    const input = sample(contents, { scripts, branch: 'main', changes: [{ path: 'notes.md', status: 'M' }] });
    const result = await offline({ ...input, mode: 'search', query });
    expect(result.text).toContain(answer);
    expect(input.project.search).not.toHaveBeenCalled();
    assertSources(result, contents);
  });

  it('keeps questions about a specific symbol as searches and ranks its definition first', async () => {
    const contents = {
      'README.md': 'Handoff notes',
      'src/main.js': 'import {handoff} from "./write"',
      'src/write.js': 'export function handoff() {}',
    };
    const input = sample(
      contents,
      {},
      Object.entries(contents).map(([path, text]) => ({ path, text, line: 1 })),
    );
    const result = await offline({ ...input, mode: 'search', query: 'Where is handoff implemented?' });
    expect(input.project.search).toHaveBeenCalledOnce();
    expect(result.sources[0].path).toBe('src/write.js');
    assertSources(result, contents);
  });

  it('includes actual conflicts and preview limits and keeps model context near the changed line', async () => {
    const contents = { 'main.js': 'old\n'.repeat(3000) + '<<<<<<< HEAD\ncode', 'README.md': 'What changed?' };
    const changes = [
      { path: 'main.js', status: 'U', diff: '@@ -3001 +3001,2 @@\n+<<<<<<< HEAD\n+code\n… (preview truncated)' },
    ];
    const input = sample(contents, { changes }, [{ path: 'README.md', line: 1, text: 'What changed?' }]);
    const query = 'What changed?';
    const result = await offline({ ...input, mode: 'search', query });
    expect(result.text).toContain('merge conflict');
    expect(result.text).toContain('in preview');
    expect(result.sources[0].line).toBe(3001);
    assertSources(result, contents);
    const grounding = await context({ ...input, query });
    expect(grounding.sources[0].path).toBe('main.js');
    expect(grounding.sources[0].text).toContain('<<<<<<< HEAD');
    expect(grounding.summary).toContain('Unmerged');
  });
});

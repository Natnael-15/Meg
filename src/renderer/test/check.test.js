// @vitest-environment node
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { runCheck } = require('../../main/check.js');
const { createProject } = require('../../main/project.js');
let temp;
let root;
let project;
let controller;

function put(file, text) {
  return fs.writeFile(path.join(root, file), text);
}
function manifest(scripts = { test: 'node task.cjs' }) {
  return put('package.json', JSON.stringify({ name: 'fixture', private: true, scripts }));
}
function run(confirm = async () => true) {
  return runCheck({ project, confirm, signal: controller.signal });
}

beforeEach(async () => {
  controller = new AbortController();
  temp = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'meg-check-'));
  root = path.join(temp, 'Test & review');
  await fs.mkdir(root);
  project = await createProject(root);
});

afterEach(async () => {
  controller.abort();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  if (path.dirname(temp) === (await fs.realpath(os.tmpdir())) && path.basename(temp).startsWith('meg-check-')) {
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 4 });
  }
});

describe('approved npm checks', () => {
  it('does not request approval without an explicit reviewable test script', async () => {
    const confirm = vi.fn();
    await expect(run(confirm)).rejects.toThrow(/test script/);
    await manifest({ start: 'node task.cjs' });
    await expect(run(confirm)).rejects.toThrow(/test script/);
    await manifest({ test: 'node \u202etask.cjs' });
    await expect(run(confirm)).rejects.toThrow(/hidden characters/);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('asks once for the exact script and root, never running after a decline or abort', async () => {
    await manifest();
    await put('task.cjs', 'require("node:fs").writeFileSync("started", "yes");');
    const confirm = vi.fn(async () => false);
    await expect(run(confirm)).rejects.toMatchObject({ name: 'AbortError' });
    expect(confirm).toHaveBeenCalledExactlyOnceWith({ root, script: 'node task.cjs' });
    controller.abort();
    await expect(run(confirm)).rejects.toMatchObject({ name: 'AbortError' });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(await fs.readdir(root)).not.toContain('started');
  });

  it('refuses a changed manifest even if scripts.test still matches', async () => {
    await manifest();
    await expect(
      run(async () => {
        await manifest({ pretest: 'node other.cjs', test: 'node task.cjs' });
        return true;
      }),
    ).rejects.toThrow(/changed/);
  });

  it('runs only the approved task, using a minimal environment and no inherited npm shell', async () => {
    await manifest({ pretest: 'node unknown.cjs', test: 'node task.cjs', posttest: 'node unknown.cjs' });
    await put('.npmrc', 'script-shell=missing-shell\nnode-options=--invalid-option\n');
    await put(
      'task.cjs',
      [
        'const assert = require("node:assert/strict");',
        'for (const key of ["OPENAI_API_KEY", "ELECTRON_RUN_AS_NODE", "NPM_TOKEN", "MEG_TEST_SECRET"]) {',
        '  assert.equal(process.env[key], undefined);',
        '}',
        'assert.equal(process.env.npm_lifecycle_event, "test");',
        'assert.equal(process.cwd(), ' + JSON.stringify(root) + ');',
        'console.log("approved task completed");',
      ].join('\n'),
    );
    for (const key of ['OPENAI_API_KEY', 'ELECTRON_RUN_AS_NODE', 'NPM_TOKEN', 'MEG_TEST_SECRET']) {
      vi.stubEnv(key, 'test-only');
    }
    vi.stubEnv('NODE_OPTIONS', '--invalid-option');
    const result = await run();
    expect(result).toMatchObject({
      passed: true,
      code: 0,
      output: expect.stringContaining('approved task completed'),
      duration: expect.any(Number),
    });
  }, 15000);

  it('combines bounded stdout and stderr, strips terminal escapes and retains the exit status', async () => {
    await manifest();
    await put(
      'task.cjs',
      [
        'process.exitCode = 7;',
        'process.stdout.write("x".repeat(45000) + "\\n\\x1b[31mnote\\x1b[0m\\n", () => {',
        '  process.stderr.write("assertion failed\\n");',
        '});',
      ].join('\n'),
    );
    const result = await run();
    expect(result.passed).toBe(false);
    expect(result.code).not.toBe(0);
    expect(result.output.length).toBeLessThan(33000);
    expect(result.output).toContain('Earlier output omitted');
    expect(result.output).toContain('note');
    expect(result.output).toContain('assertion failed');
    expect(result.output).not.toContain('\u001b');
  }, 15000);

  it.each(['abort', 'timeout'])(
    'ends the npm script tree on %s',
    async (reason) => {
      await manifest();
      await put(
        'task.cjs',
        ['require("node:fs").writeFileSync("pid", String(process.pid));', 'setTimeout(() => {}, 12000);'].join('\n'),
      );
      let expire;
      const nativeTimer = globalThis.setTimeout;
      vi.spyOn(globalThis, 'setTimeout').mockImplementation((callback, ms, ...args) => {
        if (ms === 90000) expire = callback;
        return nativeTimer(callback, ms, ...args);
      });
      const pending = run();
      const settled = pending.catch((error) => error);
      let pid;
      for (let i = 0; i < 120 && !pid; i++) {
        await wait(50);
        pid = Number(await fs.readFile(path.join(root, 'pid'), 'utf8').catch(() => ''));
      }
      expect(pid).toBeGreaterThan(0);
      if (reason === 'abort') {
        controller.abort();
        expect(await settled).toMatchObject({ name: 'AbortError' });
      } else {
        expect(expire).toBeTypeOf('function');
        expire();
        expect(await settled).toMatchObject({
          code: null,
          passed: false,
          output: expect.stringContaining('90 seconds'),
        });
      }
      // Signal zero checks existence without signalling the process.
      await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 2500 });
    },
    16000,
  );
});

const { execFile, spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');

const WINDOWS = process.platform === 'win32';
const SYSTEM = WINDOWS ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32') : '/bin';
const SHELL = path.join(SYSTEM, WINDOWS ? 'cmd.exe' : 'sh');
const OUTPUT_LIMIT = 32_000;
const TIMEOUT = 90_000;

function inside(root, target) {
  const relative = path.relative(root, target);
  return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
}

// Find a Node installation, never an npm.cmd wrapper or an executable from
// the selected directory. Resolve the real targets of version-manager links.
async function runtime(root) {
  const candidates = (process.env.PATH || '').split(path.delimiter);
  if (WINDOWS) candidates.push(path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs'));
  else candidates.push('/usr/local/bin', '/opt/homebrew/bin', '/usr/bin');
  if (!process.versions.electron) candidates.unshift(path.dirname(process.execPath));
  const directories = new Set();
  for (const location of candidates) {
    if (!path.isAbsolute(location) || inside(root, location) || location.startsWith('\\\\')) continue;
    const directory = await fs.realpath(location).catch(() => null);
    if (directory && !inside(root, directory) && !/[\\/]node_modules[\\/]\.bin$/i.test(directory)) {
      directories.add(directory);
    }
  }
  for (const directory of directories) {
    const node = await fs.realpath(path.join(directory, WINDOWS ? 'node.exe' : 'node')).catch(() => null);
    if (!node || inside(root, node)) continue;
    const bin = path.dirname(node);
    const cli = 'node_modules/npm/bin/npm-cli.js';
    for (const file of [path.join(bin, cli), path.resolve(bin, '../lib', cli), path.join(directory, 'npm')]) {
      const npm = await fs.realpath(file).catch(() => null);
      if (!npm || path.basename(npm) !== 'npm-cli.js' || inside(root, npm)) continue;
      return { node, npm, searchPath: [...new Set([bin, ...directories])].join(path.delimiter) };
    }
  }
  throw new Error('Install Node.js with npm and restart Meg to run project tests.');
}

function environment(searchPath) {
  // Do not propagate API keys, tokens, Electron flags or NODE_OPTIONS. An
  // approved npm script still runs as the user and can access local files.
  const env = {
    PATH: searchPath,
    CI: '1',
    NO_COLOR: '1',
    npm_config_update_notifier: 'false',
    npm_config_logs_max: '0',
    npm_config_userconfig: path.join(os.tmpdir(), 'meg-check-' + randomUUID() + '.npmrc'),
  };
  for (const name of ['TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA']) {
    if (process.env[name]) env[name] = process.env[name];
  }
  if (WINDOWS)
    Object.assign(env, {
      SystemRoot: path.dirname(SYSTEM),
      WINDIR: path.dirname(SYSTEM),
      ComSpec: SHELL,
      PATHEXT: '.COM;.EXE;.BAT;.CMD',
      NoDefaultCurrentDirectoryInExePath: '1',
    });
  return env;
}

function terminate(child, env) {
  if (!child.pid) return Promise.resolve();
  if (!WINDOWS) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL');
    }
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    execFile(
      path.join(SYSTEM, 'taskkill.exe'),
      ['/pid', String(child.pid), '/t', '/f'],
      { env, windowsHide: true, timeout: 5000 },
      (error) => {
        if (error) child.kill('SIGKILL');
        resolve();
      },
    );
  });
}

function aborted() {
  return new DOMException('Test run cancelled.', 'AbortError');
}

function execute({ node, npm, searchPath }, root, signal) {
  const env = environment(searchPath);
  const start = Date.now();
  return new Promise((resolve, reject) => {
    // Only the package's explicit test task is approved. No pre/post hooks,
    // workspace fan-out, extra arguments or shell fragments supplied by Meg.
    const args = [
      npm,
      '--prefix',
      root,
      '--ignore-scripts',
      '--workspaces=false',
      '--script-shell=' + SHELL,
      '--node-options=',
      'test',
    ];
    const child = spawn(node, args, {
      env,
      cwd: root,
      windowsHide: true,
      detached: !WINDOWS,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let clipped = false;
    let stopped = false;
    const append = (chunk) => {
      output += chunk;
      if (output.length > OUTPUT_LIMIT) {
        output = output.slice(-OUTPUT_LIMIT);
        clipped = true;
      }
    };
    child.stdout.setEncoding('utf8').on('data', append);
    child.stderr.setEncoding('utf8').on('data', append);
    function finish(code, timedOut = false) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      const text = stripVTControlCharacters(output).replace(/\r\n?/g, '\n').trim();
      resolve({
        code,
        passed: code === 0,
        output:
          (clipped ? '… Earlier output omitted\n' : '') +
          text +
          (timedOut ? '\nTest run stopped after 90 seconds.' : ''),
        duration: Date.now() - start,
      });
    }
    async function stop(timeout) {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      await terminate(child, env);
      child.stdout.destroy();
      child.stderr.destroy();
      if (timeout) finish(null, true);
      else reject(aborted());
    }
    const cancel = () => stop(false);
    const timer = setTimeout(() => stop(true), TIMEOUT);
    signal?.addEventListener('abort', cancel, { once: true });
    child.once('error', (error) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      if (!stopped) reject(new Error('Could not start npm test. ' + error.message));
    });
    child.once('close', (code) => {
      if (!stopped) finish(code);
    });
  });
}

async function runCheck({ project, confirm, signal }) {
  if (signal?.aborted) throw aborted();
  const { root, scripts } = await project.snapshot();
  if (signal?.aborted) throw aborted();
  const script = scripts?.test;
  if (typeof script !== 'string' || !script.trim()) {
    throw new Error('This folder needs a package.json with a test script to run npm test.');
  }
  if (script.length > 4096 || /[\p{Cc}\p{Cf}]/u.test(script)) {
    throw new Error('This test script is too long or contains hidden characters. Review it manually.');
  }
  const changed = new Error('The test script or package.json changed. Review it and run tests again.');
  const manifest = await project.read('package.json');
  try {
    if (JSON.parse(manifest.text.replace(/^\uFEFF/, '')).scripts?.test !== script) throw changed;
  } catch {
    throw changed;
  }
  const tools = await runtime(root);
  if (signal?.aborted || (await confirm({ root, script })) !== true || signal?.aborted) throw aborted();
  const current = await project.read('package.json').catch(() => null);
  if (current?.hash !== manifest.hash || current?.text !== manifest.text) throw changed;
  if (signal?.aborted) throw aborted();
  return execute(tools, root, signal);
}

module.exports = { runCheck };

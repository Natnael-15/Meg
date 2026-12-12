const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const path = require('node:path');
const fs = require('node:fs/promises');
const { allowedPath, readText } = require('./project-files');

const run = promisify(execFile);
const CHANGE_LIMIT = 200;
const DIFF_LIMIT = 12000;

async function gitReader(root) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  Object.assign(env, { GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', LC_ALL: 'C' });
  const args = [
    '--no-optional-locks',
    '--literal-pathspecs',
    '--no-pager',
    '-C',
    root,
    '--git-dir=.git',
    '--work-tree=.',
    '-c',
    'core.fsmonitor=false',
    '-c',
    'core.hooksPath=/dev/null',
  ];
  const signal = AbortSignal.timeout(4500);
  async function git(...command) {
    const { stdout } = await run('git', [...args, ...command], {
      env,
      signal,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
      timeout: 3000,
    });
    return stdout;
  }
  // A status check can itself invoke configured clean/process filters. Disable
  // these before any command inspects the working tree.
  const keys = await git('config', '--name-only', '--null', '--list');
  for (const key of new Set(keys.split('\0'))) {
    if (/^filter\..+\.(clean|process|required)$/i.test(key)) {
      args.push('-c', key + (/\.required$/i.test(key) ? '=false' : '='));
    }
  }
  return git;
}

function statusCode(xy) {
  if (xy.includes('U') || xy === 'AA' || xy === 'DD') return 'U';
  if (xy === '??') return '?';
  if (xy.includes('D')) return 'D';
  return xy.includes('A') ? 'A' : 'M';
}

async function worktreeDiff(root, git, change, hasHead) {
  let patch;
  if (change.status === '?' || !hasHead) {
    const { text } = await readText(root, change.path);
    if (!text) return undefined;
    const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
    patch = [
      '--- /dev/null',
      '+++ b/' + change.path,
      '@@ -0,0 +1,' + lines.length + ' @@',
      ...lines.slice(0, DIFF_LIMIT).map((line) => '+' + line),
    ].join('\n');
  } else {
    patch = await git(
      'diff',
      '--no-ext-diff',
      '--no-textconv',
      '--no-color',
      '--no-renames',
      '--ignore-submodules=all',
      'HEAD',
      '--',
      change.path,
    );
  }
  if (!patch || patch.includes('\0') || /^Binary files .+ differ$/m.test(patch)) return undefined;
  return patch.length > DIFF_LIMIT ? patch.slice(0, DIFF_LIMIT) + '\n… (preview truncated)' : patch;
}

async function gitSummary(root, inventory, rules) {
  const empty = { branch: null, commits: [], changes: [] };
  const marker = await fs.lstat(path.join(root, '.git')).catch(() => null);
  if (!marker || !(marker.isDirectory() || marker.isFile())) return empty;
  try {
    const git = await gitReader(root);
    const [status, log] = await Promise.all([
      git(
        'status',
        '--porcelain=v1',
        '-z',
        '--branch',
        '--no-renames',
        '--untracked-files=all',
        '--ignore-submodules=all',
      ),
      git(
        'log',
        '--no-show-signature',
        '--no-notes',
        '--no-decorate',
        '-n',
        '8',
        '-z',
        '--format=%h%x00%s%x00%cI',
      ).catch(() => ''),
    ]);
    const commits = [];
    const fields = log.split('\0');
    for (let i = 0; i + 2 < fields.length; i += 3) {
      commits.push({ hash: fields[i], subject: fields[i + 1].slice(0, 240), date: fields[i + 2] });
    }
    const [header, ...records] = status.split('\0');
    const ref = header.replace(/^## (?:No commits yet on |Initial commit on )?/, '').split('...')[0];
    const branch = ref.startsWith('HEAD (') ? commits[0]?.hash || 'HEAD' : ref;
    const changes = [];
    let truncated = false;
    for (const record of records) {
      if (!record) continue;
      const file = record.slice(3);
      const code = statusCode(record.slice(0, 2));
      if (code === 'D' ? !allowedPath(file, rules) : !inventory.has(file)) continue;
      if (changes.length === CHANGE_LIMIT) {
        truncated = true;
        break;
      }
      changes.push({ path: file, status: code });
    }
    // Bound both the number of subprocesses and simultaneous requests.
    const previews = changes.slice(0, 12);
    for (let i = 0; i < previews.length; i += 4) {
      await Promise.all(
        previews.slice(i, i + 4).map(async (change) => {
          change.diff = await worktreeDiff(root, git, change, commits.length > 0).catch(() => undefined);
        }),
      );
    }
    return { branch, commits, changes, truncated };
  } catch {
    // Git is optional. Keep a project usable when a checkout is incomplete,
    // unavailable or too large for the bounded status request.
    return { ...empty, truncated: true };
  }
}

module.exports = { gitSummary };

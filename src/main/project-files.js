const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const { isUtf8 } = require('node:buffer');
const ignore = require('ignore');

const FILE_LIMIT = 256 * 1024;
const TOTAL_LIMIT = 24 * 1024 * 1024;
const FILE_COUNT = 2000;
const ENTRY_LIMIT = 12000;
const DEPTH_LIMIT = 16;
const DIR_LIMIT = 1000;

const generated = new Set([
  'node_modules',
  'dist',
  'out',
  'build',
  'target',
  'coverage',
  'vendor',
  'venv',
  '__pycache__',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'bun.lock',
  'composer.lock',
  'cargo.lock',
  'poetry.lock',
  'uv.lock',
  'gemfile.lock',
  'npm-shrinkwrap.json',
]);
const visibleDots = new Set(['.gitignore', '.editorconfig', '.gitattributes', '.github', '.prettierrc', '.nvmrc']);
const sensitive =
  /(?:^|[._-])(?:env|secrets?|credentials?|passwords?|private[-_]?key|api[-_]?keys?|service[-_]?accounts?|access[-_]?tokens?|id_(?:rsa|dsa|ecdsa|ed25519))(?:[._-]|$)|\.(?:pem|p12|pfx|key|crt|cer|jks|keystore|kdbx|tfstate|ovpn)$/i;
const binary =
  /\.(?:png|jpe?g|gif|bmp|ico|webp|avif|mp[34]|m4a|wav|mov|mkv|ogg|webm|woff2?|ttf|otf|pdf|docx?|xlsx?|pptx?|zip|gz|tar|7z|rar|exe|bin|dll|so|dylib|o|a|jar|class|wasm|sqlite3?|db|pyc|map|min\.js|min\.css|log)$/i;

function isText(data) {
  return isUtf8(data) && !data.some((b) => b < 9 || (b > 13 && b < 32));
}

function eligible(name) {
  const lower = name.toLowerCase();
  return (
    name &&
    !/[\\:\p{Cc}]/u.test(name) &&
    !/[. ]$/.test(name) &&
    (!name.startsWith('.') || visibleDots.has(lower)) &&
    !generated.has(lower) &&
    !sensitive.test(name) &&
    !binary.test(name)
  );
}

// Paths exposed outside this module use exact case and '/' on every platform.
function allowedPath(file, rules) {
  const parts = file.replace(/\/$/, '').split('/');
  if (parts.length > DEPTH_LIMIT + 1 || !parts.every(eligible)) return false;
  let ignored = false;
  for (const { prefix, matcher } of rules) {
    if (!file.startsWith(prefix)) continue;
    const result = matcher.test(file.slice(prefix.length));
    if (result.ignored || result.unignored) ignored = result.ignored;
  }
  return !ignored;
}

async function checkLocation(root, relative) {
  const full = path.join(root, relative);
  const stat = await fs.lstat(full);
  if (stat.isSymbolicLink() || (await fs.realpath(full)) !== full) {
    throw new Error('Project links are excluded.');
  }
  return stat;
}

// Validate both the path and the opened object. Never follow links or decode
// binary / malformed UTF-8 into replacement characters that could be saved.
async function readText(root, relative, budget) {
  const stat = await checkLocation(root, relative);
  if (!stat.isFile() || stat.nlink !== 1) throw new Error('Only regular project files are supported.');
  if (stat.size > FILE_LIMIT) throw Object.assign(new Error('File exceeds 256 KiB.'), { code: 'EFBIG' });
  if (budget) {
    budget.remaining -= stat.size;
    if (budget.remaining < 0) throw new Error('Scan limit reached.');
  }
  const handle = await fs.open(path.join(root, relative), constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const current = await handle.stat();
    if (stat.dev !== current.dev || stat.ino !== current.ino || stat.size !== current.size || current.nlink !== 1) {
      throw new Error('File changed while opening. Try again.');
    }
    const bytes = Buffer.alloc(stat.size + 1);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== stat.size) throw new Error('File changed while reading. Try again.');
    const data = bytes.subarray(0, bytesRead);
    if (!isText(data)) throw new Error('Only UTF-8 text files are supported.');
    return { text: data.toString('utf8'), size: stat.size, mode: stat.mode };
  } finally {
    await handle.close();
  }
}

async function folderRules(root, prefix, inherited) {
  let file;
  try {
    file = await readText(root, prefix + '.gitignore');
  } catch (error) {
    if (error.code === 'ENOENT') return inherited;
    throw error;
  }
  return [...inherited, { prefix, matcher: ignore().add(file.text) }];
}

// Re-read rules for direct reads, proposals, apply and undo. A changed
// .gitignore can revoke access before the next full project refresh.
async function checkRules(root, file, cache = new Map()) {
  let prefix = '';
  let rules = [];
  for (const part of file.split('/')) {
    if (!cache.has(prefix)) cache.set(prefix, folderRules(root, prefix, rules));
    rules = await cache.get(prefix);
    prefix += part;
    if (prefix !== file) prefix += '/';
    if (!allowedPath(prefix, rules)) {
      throw new Error('File is ignored by this project.');
    }
  }
}

async function scan(root) {
  const files = [];
  const queue = [{ prefix: '', inherited: [] }];
  const allRules = [];
  const budget = { remaining: TOTAL_LIMIT };
  let remaining = ENTRY_LIMIT;
  let truncated = false;
  for (const { prefix, inherited } of queue) {
    if (!remaining || files.length >= FILE_COUNT || budget.remaining < 0) {
      truncated = true;
      break;
    }
    let rules;
    const candidates = [];
    try {
      await checkLocation(root, prefix.slice(0, -1));
      rules = await folderRules(root, prefix, inherited);
      if (rules.length > inherited.length) allRules.push(rules.at(-1));
      const dir = await fs.opendir(path.join(root, prefix));
      for await (const entry of dir) {
        if (!remaining) {
          truncated = true;
          break;
        }
        remaining--;
        const relative = prefix + entry.name;
        if (!allowedPath(relative + (entry.isDirectory() ? '/' : ''), rules)) continue;
        if (entry.isDirectory()) {
          if (relative.split('/').length > DEPTH_LIMIT || queue.length >= DIR_LIMIT) truncated = true;
          else queue.push({ prefix: relative + '/', inherited: rules });
        } else if (entry.isFile()) candidates.push(relative);
      }
    } catch (error) {
      if (!prefix) throw error;
      truncated = true;
      continue;
    }

    // Limit simultaneous file handles and avoid walking large generated trees.
    candidates.sort();
    for (let i = 0; i < candidates.length;) {
      if (files.length >= FILE_COUNT || budget.remaining < 0) {
        truncated = true;
        break;
      }
      // Preserve filename order close to the cutoff even on slower disks.
      const count = Math.min(12, Math.max(1, Math.floor(budget.remaining / FILE_LIMIT)));
      const batch = candidates.slice(i, i + count);
      i += batch.length;
      const entries = await Promise.all(
        batch.map(async (file) => {
          try {
            const { size } = await readText(root, file, budget);
            return { path: file, size };
          } catch (error) {
            if (error.code || budget.remaining < 0) truncated = true;
            return null;
          }
        }),
      );
      for (const entry of entries) {
        if (!entry) continue;
        if (files.length >= FILE_COUNT) {
          truncated = true;
          break;
        }
        files.push(entry);
      }
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, truncated, rules: allRules };
}

module.exports = { FILE_LIMIT, TOTAL_LIMIT, scan, checkRules, readText, allowedPath, isText };

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { diffLines } = require('diff');
const { scan, FILE_LIMIT, TOTAL_LIMIT, readText, checkRules, isText } = require('./project-files');
const { gitSummary } = require('./project-git');

const hash = (text) => createHash('sha256').update(text).digest('hex');
const filler = new Set(
  (
    'about an and are as at be by can code could did do does file files find for from give ' +
    'have how in is it me my of on or our please project show that the their there this to use was we what ' +
    'when where which who why will with would you'
  ).split(' '),
);

function keywords(query) {
  const words = query.match(/[\p{L}\p{N}]{2,}/gu) || [];
  return [...new Set(words.filter((word) => !filler.has(word)))].slice(0, 12);
}

function matches(file, text, query, terms) {
  const matches = [];
  const name = file.toLowerCase();
  const byPath = name.includes(query);
  const pathScore = terms.filter((word) => name.includes(word)).length;
  const lines = text.split(/\r?\n/);
  const byScore = (a, b) => b.score - a.score || a.line - b.line;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].toLowerCase();
    const exact = line.indexOf(query);
    const hits = terms.filter(
      (word) =>
        line.includes(word) || (word.length > 4 && word.endsWith('ies') && line.includes(word.slice(0, -3) + 'y')),
    );
    if (exact < 0 && !hits.length && (i || !(byPath || pathScore))) continue;
    // Literal matches outrank every combination of shared keywords. Prefer
    // lines that cover more of the question and files with relevant names.
    const declaration = /\b(?:class|function|def|func|fn|interface|const|let|var)\s+([\p{L}\p{N}_$]+)/u.exec(line);
    const definesTerm = declaration && hits.some((word) => declaration[1].includes(word));
    const score =
      (exact >= 0 ? 500 : 0) + (byPath ? 200 : 0) + (definesTerm ? 15 : 0) + hits.length * 10 + pathScore * 3;
    const focus = exact >= 0 ? exact : hits.length ? line.indexOf(hits[0]) : 0;
    const start = Math.max(0, focus - 100);
    const snippet =
      (start ? '…' : '') + lines[i].slice(start, start + 360).trim() + (lines[i].length > start + 360 ? '…' : '');
    matches.push({ score, path: file, line: i + 1, text: snippet });
    if (matches.length === 64) matches.sort(byScore).splice(12);
  }
  return matches.sort(byScore).slice(0, 12);
}

function preview(before, after) {
  const changes = diffLines(before, after, { timeout: 200, maxEditLength: 2500 });
  if (!changes || changes.reduce((sum, part) => sum + part.count, 0) > 16000) {
    throw new Error('This change is too large to review. Try a smaller edit.');
  }
  const hunks = [];
  let added = 0;
  let removed = 0;
  for (const part of changes) {
    const type = part.added ? 'add' : part.removed ? 'remove' : 'same';
    if (part.added) added += part.count;
    if (part.removed) removed += part.count;
    for (const text of part.value.replace(/\r?\n$/, '').split(/\r?\n/)) hunks.push({ type, text });
  }
  return { hunks, added, removed };
}

async function createProject(folder) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || !(await fs.lstat(folder)).isDirectory()) {
    throw new Error('Choose a local project folder.');
  }
  const root = await fs.realpath(folder);
  const proposals = new Map();
  let inventory;
  async function refresh() {
    const result = await scan(root);
    inventory = new Set(result.files.map((entry) => entry.path));
    return { ...result, inventory };
  }

  // A renderer path must match the inventory verbatim, before any path joins.
  async function load(file, cache, budget) {
    if (!inventory) await refresh();
    if (!inventory.has(file)) throw new Error('File is unavailable or outside the project index. Refresh the folder.');
    await checkRules(root, file, cache);
    return readText(root, file, budget);
  }

  async function read(file) {
    const { text } = await load(file);
    return { path: file, text, hash: hash(text) };
  }

  async function snapshot() {
    const { files, truncated, rules, inventory: indexed } = await refresh();
    const repo = await gitSummary(root, indexed, rules);
    let scripts = {};
    let description = '';
    if (indexed.has('package.json')) {
      try {
        const pkg = JSON.parse((await load('package.json')).text.replace(/^\uFEFF/, ''));
        if (typeof pkg.description === 'string') description = pkg.description.trim().slice(0, 500);
        if (pkg.scripts && typeof pkg.scripts === 'object' && !Array.isArray(pkg.scripts)) {
          scripts = Object.fromEntries(Object.entries(pkg.scripts).filter(([, value]) => typeof value === 'string'));
        }
      } catch {
        // A half-edited manifest must not prevent the rest of the project from opening.
      }
    }
    if (!description) {
      const readme = files.find((entry) => /^readme(?:\.md|\.txt)?$/i.test(entry.path));
      if (readme) {
        const contents = await load(readme.path).catch(() => null);
        description =
          contents?.text
            .split(/\r?\n/)
            .find((line) => /^\p{L}/u.test(line))
            ?.slice(0, 500) || '';
      }
    }
    return {
      name: path.basename(root) || root,
      root,
      files,
      ...repo,
      scripts,
      description,
      truncated: truncated || !!repo.truncated,
    };
  }

  async function search(input) {
    const query = typeof input === 'string' ? input.trim().toLowerCase().slice(0, 240) : '';
    if (!query) return [];
    if (!inventory) await refresh();
    const files = [...inventory];
    const terms = keywords(query);
    const results = [];
    const cache = new Map();
    const budget = { remaining: TOTAL_LIMIT };
    for (let i = 0; i < files.length && budget.remaining >= 0; i += 12) {
      const batch = await Promise.all(
        files.slice(i, i + 12).map(async (file) => {
          const record = await load(file, cache, budget).catch(() => null);
          return record ? matches(file, record.text, query, terms) : [];
        }),
      );
      results.push(...batch.flat());
    }
    return results
      .sort((a, b) => b.score - a.score)
      .slice(0, 60)
      .map(({ path, line, text }) => ({ path, line, text }));
  }

  async function propose(file, originalHash, newText) {
    if (typeof newText !== 'string' || !newText.isWellFormed()) {
      throw new Error('Replacement must be valid UTF-8 text.');
    }
    if (newText.length > FILE_LIMIT) throw new Error('Replacement exceeds 256 KiB.');
    const { text, hash: currentHash } = await read(file);
    if (currentHash !== originalHash) throw new Error('The file changed. Review the current version before editing.');
    let next = newText;
    if (text.includes('\r\n') && !/(?<!\r)\n/.test(text)) next = next.replace(/\r?\n/g, '\r\n');
    if (text.startsWith('\uFEFF') && !next.startsWith('\uFEFF')) next = '\uFEFF' + next;
    if (text === next) throw new Error('No changes to review.');
    if (Buffer.byteLength(next) > FILE_LIMIT) throw new Error('Replacement exceeds 256 KiB.');
    if (!isText(Buffer.from(next))) throw new Error('Only UTF-8 text files are supported.');
    const id = randomUUID();
    const diff = preview(text, next);
    if (proposals.size >= 64) proposals.delete(proposals.keys().next().value);
    proposals.set(id, { file, original: text, next, applied: false });
    return { id, path: file, ...diff };
  }

  // Keep proposal contents and destination in the main process. Serialize
  // decisions and compare the live file again just before atomic replacement.
  let tail = Promise.resolve();
  function decide(id, action) {
    const job = tail.then(async () => {
      const proposal = proposals.get(id);
      if (!proposal || proposal.applied !== (action === 'undo')) {
        throw new Error('This change is no longer available. Request a new edit.');
      }
      const { file, original, next } = proposal;
      if (action === 'reject') {
        proposals.delete(id);
        return { path: file };
      }
      const expected = proposal.applied ? next : original;
      const replacement = proposal.applied ? original : next;
      const destination = path.join(root, file);
      const temp = path.join(path.dirname(destination), '.meg-' + randomUUID() + '.tmp');
      const verify = async () => {
        const { text, mode } = await load(file);
        if (text !== expected)
          throw new Error('File changed on disk. Refresh before editing. Nothing was overwritten.');
        if (!(mode & 0o222)) throw new Error('This file is read-only.');
        return mode;
      };
      const mode = await verify();
      const handle = await fs.open(temp, 'wx', 0o600);
      try {
        try {
          await handle.writeFile(replacement, 'utf8');
          await handle.chmod(mode & 0o777);
          await handle.sync();
        } finally {
          await handle.close();
        }
        await verify();
        await fs.rename(temp, destination);
      } catch (error) {
        await fs.unlink(temp).catch(() => {});
        throw error;
      }
      if (proposal.applied) proposals.delete(id);
      else proposal.applied = true;
      return { path: file, hash: hash(replacement) };
    });
    tail = job.catch(() => {});
    return job;
  }

  return {
    snapshot,
    read,
    search,
    propose,
    apply: (id) => decide(id, 'apply'),
    reject: (id) => decide(id, 'reject'),
    undo: (id) => decide(id, 'undo'),
  };
}

module.exports = { createProject };

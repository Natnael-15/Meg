// These reports and model context share the same indexed, project-relative files.
// Keep source numbers in reading order and never cite a line that could not be read.
const { posix } = require('node:path');

const MAX_SOURCES = 8;
const ENTRY = /^(?:src\/)?(?:main|index|app|server|cli|__main__)\.(?:[mc]?[jt]sx?|py|go|rs|rb|php|java)$/i;
const TEST = /(?:^|\/)(?:tests?|specs?|__tests__|test_[^/]+)(?:\/|\.)|[._-](?:spec|test)\./i;
const TASK = /^\s*(?:[-*+]\s+\[ \]\s+|(?:(?:\/\/+|#|\/\*+|\*|<!--|--)\s*)?(?:TODO|FIXME)\b[\s:()-]*)(.+)/i;
const DONE = /^\s*[-*+]\s+\[x\]\s+(.+)/i;
const STATUS = { M: 'Modified', A: 'Added', D: 'Deleted', '?': 'Untracked', U: 'Unmerged', R: 'Renamed' };

function short(text, length) {
  const value = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  return value.length > length ? value.slice(0, length - 1).trimEnd() + '…' : value;
}

// Treat project text as data. A Markdown link or [42] in a commit subject
// must not become navigation or a source citation in a generated report.
function plain(text, length = 160) {
  return short(text, length)
    .replace(/\[(\d+)\]/g, '($1)')
    .replace(/[\\`*_[\]<>]/g, '\\$&');
}

function code(text) {
  return (
    '`' +
    short(text, 130)
      .replaceAll('`', 'ˋ')
      .replace(/\[(\d+)\]/g, '($1)') +
    '`'
  );
}

function relative(path) {
  return typeof path === 'string' && path && !/^(?:[a-z]:|\/)|\\|(?:^|\/)\.\.(?:\/|$)/i.test(path);
}

function reader({ project, snapshot, pins = [] }) {
  const files = new Set(snapshot.files.map((file) => file.path).filter(relative));
  const pinned = [...new Set(pins)].filter((path) => files.has(path)).slice(0, 4);
  const cache = new Map();
  const sources = [];

  async function read(path) {
    if (!files.has(path)) return [];
    if (!cache.has(path)) {
      try {
        const { text } = await project.read(path);
        cache.set(path, text ? text.split(/\r?\n/) : []);
      } catch {
        // The file can disappear or move between indexing and reporting.
        cache.set(path, []);
      }
    }
    return cache.get(path);
  }

  async function cite(path, line = 1) {
    const index = sources.findIndex((source) => source.path === path && source.line === line);
    if (index !== -1) return ` [${index + 1}]`;
    if (sources.length >= MAX_SOURCES) return '';
    const lines = await read(path);
    if (line > lines.length) return '';
    if (!lines[line - 1]?.trim()) line = lines.findIndex((value, i) => i >= line - 1 && value.trim()) + 1;
    if (!line) return '';
    const text = lines
      .slice(line - 1, line + 11)
      .join('\n')
      .slice(0, 750);
    sources.push({ path, line, text });
    return ` [${sources.length}]`;
  }

  const paths = [...files];
  const readme = paths.find((path) => /^readme(?:\.[^/]+)?$/i.test(path));
  return { files, pinned, readme, read, cite, sources };
}

function gitSummary({ branch, commits, changes }) {
  if (!branch && !commits.length && !changes.length) return 'No Git history is available for this folder.';
  const count = changes.length;
  const status = count ? `${count} changed file${count === 1 ? '' : 's'}` : 'No visible changes';
  return status + (branch ? ` on ${code(branch)}` : '') + '.';
}

async function manifestInfo(book) {
  const manifest = await book.read('package.json');
  let pkg = {};
  try {
    if (manifest.length) pkg = JSON.parse(manifest.join('\n').replace(/^\uFEFF/, '')) || {};
  } catch {
    // A malformed manifest should not hide other project files.
  }
  const manager = /^(npm|pnpm|yarn|bun)@/.exec(pkg.packageManager)?.[1] || 'npm';
  const scriptLine = manifest.findIndex((line) => /"scripts"\s*:/.test(line)) + 1;
  const command = (key) => code(`${manager} run ${key}`);
  return { manifest, pkg, command, scriptLine };
}

async function purpose(book, snapshot, manifest) {
  const line = manifest.findIndex((value) => /"description"\s*:/.test(value)) + 1;
  if (snapshot.description && line) return plain(snapshot.description, 230) + (await book.cite('package.json', line));
  const lines = await book.read(book.readme);
  const intro = lines.findIndex((value) => /^\p{L}.{18,}/u.test(value));
  if (intro !== -1) return plain(lines[intro], 230) + (await book.cite(book.readme, intro + 1));
  return plain(snapshot.description, 230);
}

async function overview(book, snapshot) {
  const { files, pinned, read, readme, cite } = book;
  const paths = [...files];
  const parts = [];
  const { manifest, pkg, command, scriptLine } = await manifestInfo(book);
  const description = await purpose(book, snapshot, manifest);
  if (description) parts.push(description);
  const count = files.size;
  parts.push(`${count}${snapshot.truncated ? '+' : ''} indexed file${count === 1 ? '' : 's'}. ${gitSummary(snapshot)}`);
  if (!count) {
    parts.push('I couldn’t find readable project files. Try opening the folder that holds your source or notes.');
    return parts;
  }

  const main = typeof pkg.main === 'string' ? pkg.main.replace(/^\.\//, '') : '';
  const entry = files.has(main)
    ? main
    : paths.find((path) => ENTRY.test(path)) || paths.find((path) => path === 'index.html');
  const test =
    paths.find((path) => TEST.test(path) && !/^(?:sample|example)s?\//i.test(path)) ||
    paths.find((path) => TEST.test(path));
  const places = new Map();
  function add(path, label) {
    if (files.has(path) && !places.has(path)) places.set(path, label);
  }
  for (const path of pinned) add(path, 'Pinned');
  add(entry, 'Entry point');
  if (entry && /\.[mc]?[jt]sx?$/i.test(entry)) {
    const lines = (await read(entry)).slice(0, 80);
    for (const line of lines) {
      const match = line.match(/(?:from\s*|require\(\s*)['"](\.[./][^'"]+)['"]/);
      if (!match) continue;
      const base = posix.join(posix.dirname(entry), match[1]);
      const imported = [base, base + '.js', base + '.ts', base + '.tsx', base + '.jsx'].find((path) => files.has(path));
      if (imported && !/\.(?:css|scss|svg|json)$/.test(imported)) {
        add(imported, 'Imported by ' + code(posix.basename(entry)));
        break;
      }
    }
  }
  add(test, 'Tests');
  add(readme, 'Overview');
  if (places.size < 2) {
    for (const path of paths) {
      add(path, 'File');
      if (places.size >= 3) break;
    }
  }
  const links = [];
  for (const [path, label] of [...places].slice(0, 4)) {
    links.push(`- ${label} · ${code(path)}${await cite(path)}`);
  }
  parts.push('### Where to start\n' + links.join('\n'));

  const scripts = ['dev', 'start', 'test', 'build', 'check', 'lint'].filter((key) => snapshot.scripts[key]);
  if (scripts.length && scriptLine) {
    parts.push(
      '**Scripts** · ' + scripts.slice(0, 4).map(command).join(' · ') + (await cite('package.json', scriptLine)),
    );
  }
  return parts;
}

async function taskLists(book, snapshot, includeDone) {
  const candidates = new Set([
    ...book.pinned,
    ...snapshot.changes.map((change) => change.path).filter((path) => book.files.has(path)),
    ...[...book.files].filter((path) => /(?:^|\/)(?:notes|todo|roadmap|readme)\b/i.test(path)),
    ...book.files,
  ]);
  const open = [];
  const done = [];
  for (const path of [...candidates].slice(0, 16)) {
    const lines = await book.read(path);
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index];
      const checked = includeDone && DONE.exec(line);
      const match = checked || TASK.exec(line);
      if (!match) continue;
      const items = checked ? done : open;
      if (items.length < (checked ? 2 : 3)) {
        const item = plain(match[1].replace(/(?:-->|\*\/)$/, ''), 125);
        items.push({ path, line: index + 1, item });
      }
      if (open.length === 3 && (!includeDone || done.length === 2)) break;
    }
  }
  const parts = [];
  for (const [title, items] of [
    ['Checked off', done],
    ['Open tasks', open],
  ]) {
    if (items.length) {
      const rows = [];
      for (const { path, line, item } of items) rows.push(`- ${item} · ${code(path)}${await book.cite(path, line)}`);
      parts.push('### ' + title + '\n' + rows.join('\n'));
    }
  }
  return parts;
}

// Examine only added lines, ignoring patch headers and unchanged context.
function review({ diff = '', status }) {
  let added = 0;
  let removed = 0;
  let nextLine = 0;
  let first = 0;
  let issue;
  for (const row of diff.split(/\r?\n/)) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(row);
    if (hunk) {
      nextLine = Number(hunk[1]) || 1;
    } else if (nextLine && row.startsWith('-')) {
      removed++;
    } else if (nextLine && row.startsWith(' ')) {
      nextLine++;
    } else if (nextLine && row.startsWith('+')) {
      added++;
      first ||= nextLine;
      const value = row.slice(1).trim();
      if (/^(?:<<<<<<<|>>>>>>>)(?:\s|$)/.test(value)) {
        issue = { label: 'Resolve the conflict marker', line: nextLine, priority: 3 };
      } else if ((!issue || issue.priority < 2) && /\b(?:test|it|describe)\.(?:only|skip)\s*\(/.test(value)) {
        issue = { label: 'Check the focused or skipped test', line: nextLine, priority: 2 };
      } else if (!issue && /^(?:debugger\b|breakpoint\(\))/.test(value)) {
        issue = { label: 'Remove the breakpoint before shipping', line: nextLine, priority: 1 };
      } else if (!issue && TASK.test(value)) {
        issue = { label: 'Open task · ' + plain(TASK.exec(value)[1], 95), line: nextLine, priority: 1 };
      }
      nextLine++;
    }
  }
  if (status === 'U') issue = { label: 'Resolve the merge conflict', line: issue?.line || first, priority: 3 };
  return { added, removed, issue, line: issue?.line || first || 1 };
}

async function progress(book, snapshot, handoff) {
  const hasGit = snapshot.branch || snapshot.commits.length || snapshot.changes.length;
  const parts = handoff && !hasGit ? [] : [gitSummary(snapshot)];
  const changes = snapshot.changes.filter((change) => relative(change.path));
  if (changes.length) {
    const rows = changes.map((change) => ({ ...change, ...review(change) }));
    const priority = (row) => row.issue?.priority || (row.status === 'D' ? -1 : 0);
    rows.sort((a, b) => priority(b) - priority(a));
    const listed = [];
    for (const row of rows.slice(0, handoff ? 4 : 7)) {
      const partial = row.diff?.endsWith('… (preview truncated)') ? ' in preview' : '';
      const counts = row.added || row.removed ? ` (+${row.added} −${row.removed}${partial})` : '';
      const ref = row.status === 'D' ? '' : await book.cite(row.path, row.line);
      const insight = row.issue ? ` — ${row.issue.label}` : '';
      listed.push(`- ${STATUS[row.status] || 'Changed'} ${code(row.path)}${counts}${insight}${ref}`);
    }
    const extra = rows.length - listed.length;
    if (extra) listed.push(`- ${extra} more changed file${extra === 1 ? '' : 's'}`);
    parts.push('### In progress\n' + listed.join('\n'));
    if (
      !handoff &&
      rows.some((row) => ENTRY.test(row.path) || /^src\//.test(row.path)) &&
      !rows.some((row) => TEST.test(row.path))
    ) {
      const test = [...book.files].find((path) => TEST.test(path));
      if (test)
        parts.push(
          'No test file appears in the changes. Check that the new behavior is covered, starting with ' +
            code(test) +
            (await book.cite(test)) +
            '.',
        );
    }
  }
  if (snapshot.commits.length && (handoff || !changes.length)) {
    const history = snapshot.commits.slice(0, 3).map(({ hash, subject }) => `- ${code(hash)} ${plain(subject, 120)}`);
    parts.push('### Recent commits\n' + history.join('\n'));
  }
  if (handoff || !changes.length) {
    parts.push(...(await taskLists(book, snapshot, handoff && !hasGit)));
    if (handoff && snapshot.scripts.test) {
      const { command, scriptLine } = await manifestInfo(book);
      if (scriptLine) parts.push('**Verify with** ' + command('test') + (await book.cite('package.json', scriptLine)));
    }
    if (!hasGit && !handoff && parts.length === 1) {
      parts.push('Open a Git working tree to review local edits and recent commits.');
    }
    if (handoff && !parts.length) parts.push('No commits, changes or open tasks surfaced in the files checked.');
  }
  return parts;
}

async function ranked(book, project, query) {
  if (!query || !book.files.size) return [];
  const matches = (await project.search(query)).filter((hit) => book.files.has(hit.path));
  const lower = query.toLowerCase();
  const hits = new Map();
  // A function definition usually answers a location question better than
  // an import of the same symbol. Keep exact matches and pinned files first.
  for (const match of matches) {
    const { path, text = '' } = match;
    const name = path.toLowerCase();
    let score = book.pinned.includes(path) ? 100 : 0;
    if (lower.includes(name) || name.includes(lower)) score += 30;
    if (text.toLowerCase().includes(lower)) score += 20;
    if (/\b(?:function|class|def|fn|func)\s+\w+|=>\s*\{/.test(text)) score += 6;
    if (/^\s*(?:import\b|\/\/|#|\/\*)/.test(text)) score -= 2;
    if (TEST.test(path) && !/\b(?:tests?|specs?|coverage)\b/i.test(query)) score -= 3;
    if (/\.(?:md|txt|rst)$/i.test(path) && !/\b(?:notes?|docs?|tasks?|todo|readme)\b/i.test(query)) score -= 1;
    if (!hits.has(path) || hits.get(path).score < score) hits.set(path, { ...match, score });
  }
  for (const path of book.files) {
    const name = posix.basename(path).toLowerCase();
    if (!hits.has(path) && (path.toLowerCase().includes(lower) || lower.includes(name))) {
      hits.set(path, { path, line: 1, score: 1 });
    }
  }
  return [...hits.values()].sort((a, b) => b.score - a.score);
}

async function search(book, project, query, snapshot) {
  if (!query) return ['Search for a file name, function or phrase from your project.'];
  const hits = await ranked(book, project, query);
  const results = [];
  for (const { path, line, text } of hits.slice(0, 6)) {
    const lines = await book.read(path);
    const index = lines[line - 1]?.trim() ? line - 1 : lines.findIndex((value) => value.trim());
    if (index < 0) continue;
    const snippet = lines[index].length > 360 && text ? text : lines[index];
    results.push(`- ${code(path + ':' + (index + 1))}${await book.cite(path, index + 1)}  \n  ${code(snippet)}`);
  }
  if (!results.length) {
    return [`I couldn’t find ${code(query)} in the indexed files. Try a shorter phrase or the exact file name.`];
  }
  return [`Closest matches for ${code(query)}${snapshot.truncated ? ' in the partial index' : ''}`, results.join('\n')];
}

// Route only whole, unambiguous questions. A query about a specific
// symbol (e.g. “where is handoff implemented?”) stays a project search.
function questionMode(query, projectName) {
  if (query.length > 180) return 'search';
  const q = query
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replaceAll('’', "'")
    .replace(/[.?!]+$/, '')
    .replace(/^(?:can you |please )/, '');
  if (
    /^(?:what changed|what has changed|what did i change)$/.test(q) ||
    /^(?:review|show) (?:my |the )?(?:local )?changes$/.test(q) ||
    q === 'review what changed and what needs attention'
  )
    return 'changes';

  if (
    /^(?:catch me up|where did i leave off|what(?:'s| is) next)$/.test(q) ||
    /^what should i (?:do|work on) next$/.test(q) ||
    /^(?:write|create) a handoff(?: for my next session)?$/.test(q)
  )
    return 'handoff';

  const name = projectName.toLowerCase();
  const target = q.match(/^how (?:do|can) i (?:run|start|test) (.+)$/)?.[1];
  if (target && (target === name || /^(?:it|this|(?:this|the) (?:project|app|repo|tests))$/.test(target)))
    return 'brief';
  if (
    q === `what does ${name} do` ||
    q === 'where do i start' ||
    q === 'give me a tour of this project' ||
    /^what does this (?:project|repo|app) do$/.test(q) ||
    /^(?:explain|summari[sz]e) this (?:project|repo|folder)$/.test(q)
  )
    return 'brief';
  return 'search';
}

async function offline(input) {
  const { project, snapshot, query = '', notes = '' } = input;
  const mode = input.mode === 'search' ? questionMode(query, snapshot.name) : input.mode;
  const book = reader(input);
  let parts;
  if (mode === 'brief') {
    parts = ['## ' + plain(snapshot.name), ...(await overview(book, snapshot))];
  } else if (mode === 'changes' || mode === 'handoff') {
    const handoff = mode === 'handoff';
    parts = [`## ${plain(snapshot.name)} · ${handoff ? 'Handoff' : 'Changes'}`];
    if (handoff) {
      const description = await purpose(book, snapshot, await book.read('package.json'));
      if (description) parts.push(description);
      if (notes.trim()) parts.push('**Project notes**\n\n' + plain(notes, 750));
      if (book.pinned.length) {
        const links = [];
        for (const path of book.pinned) links.push(code(path) + (await book.cite(path)));
        parts.push('**Pinned files** · ' + links.join(' · '));
      }
    }
    parts.push(...(await progress(book, snapshot, handoff)));
    if (snapshot.truncated) parts.push('_The project index is partial. Some changes may be missing._');
  } else {
    parts = await search(book, project, query.trim(), snapshot);
  }
  return { text: parts.join('\n\n'), sources: book.sources };
}

async function context(input) {
  const { project, snapshot, query = '', notes = '' } = input;
  const book = reader(input);
  const hits = await ranked(book, project, query.trim());
  const changes = snapshot.changes.filter((change) => relative(change.path));
  const question = questionMode(query, snapshot.name);
  const changesFirst = question === 'changes' || /\b(?:diff|uncommitted|staged|git changes)\b/i.test(query);
  const touched = changes.slice(0, 8).map((change) => ({ ...change, ...review(change) }));
  const changedFiles = touched.map(({ path, status, added, removed, issue, diff }) => {
    const counts =
      added || removed ? ` +${added} -${removed}${diff?.endsWith('… (preview truncated)') ? ' in preview' : ''}` : '';
    const insight = issue ? ' (' + issue.label + ')' : '';
    return changesFirst ? `${STATUS[status] || 'Changed'} ${path}${counts}${insight}` : path;
  });
  let summary = [
    [short(snapshot.name, 80), short(snapshot.description, 220)].filter(Boolean).join(' · '),
    gitSummary(snapshot),
    snapshot.truncated && 'Partial project index.',
    changes.length && 'Changed files: ' + short(changedFiles.join(', '), changesFirst ? 600 : 260),
    snapshot.commits.length && 'Latest commit: ' + short(snapshot.commits[0].subject, 120),
    notes.trim() && 'User notes: ' + notes.trim().slice(0, 800),
  ]
    .filter(Boolean)
    .join('\n');

  const entry = [book.readme, 'package.json', ...[...book.files].filter((path) => ENTRY.test(path))];
  const candidates = new Set([
    ...book.pinned,
    ...(changesFirst ? touched.map((change) => change.path) : []),
    ...(question === 'brief' ? entry : []),
    ...hits.map((hit) => hit.path),
    ...entry,
    ...changes.map((change) => change.path),
  ]);
  const paths = [...candidates].filter((path) => book.files.has(path)).slice(0, 6);
  const sources = [];
  let remaining = 9950 - summary.length;
  for (const [index, path] of paths.entries()) {
    const lines = await book.read(path);
    if (!lines.length) continue;
    // Reserve room for later files. Give pinned files more space, and center
    // long excerpts near a relevant hit instead of always sending the header.
    const left = paths.length - index - 1;
    const cap = Math.min(book.pinned.includes(path) ? 4800 : 2800, remaining - left * 900 - path.length - 45);
    if (cap < 100) continue;
    const hit = (changesFirst && touched.find((item) => item.path === path)) || hits.find((item) => item.path === path);
    const anchor = hit && lines[hit.line - 1] ? hit.line - 1 : 0;
    let start = lines.join('\n').length <= cap ? 0 : anchor;
    let before = 0;
    while (start > 0 && before + lines[start - 1].length + 1 < cap / 3) {
      before += lines[--start].length + 1;
    }
    const text = lines.slice(start).join('\n').slice(0, cap);
    if (!text.trim()) continue;
    sources.push({ path, line: start + 1, text });
    remaining -= path.length + text.length + 45;
  }
  const missed =
    Math.min(new Set(input.pins || []).size, 4) - sources.filter((source) => book.pinned.includes(source.path)).length;
  if (missed) summary += `\nPinned files without readable context: ${missed}`;
  return { summary, sources };
}

module.exports = { offline, context };

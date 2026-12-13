const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const conversations = { id: 'general', name: 'Conversations', root: '' };

function headings(threads) {
  return threads
    .filter((t) => typeof t?.id === 'string' && typeof t.title === 'string')
    .map(({ id, title, updatedAt }) => {
      const item = { id, title };
      if (Number.isFinite(updatedAt) || typeof updatedAt === 'string') item.updatedAt = updatedAt;
      return item;
    });
}

async function json(file, initial) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return initial;
    throw new Error('Could not read ' + path.basename(file) + '. Meg left the original file intact.');
  }
}

async function openProfile(root, samplePath) {
  await fs.mkdir(root, { recursive: true });
  const sample = path.join(root, 'Daybreak');
  if (!(await fs.stat(sample).catch(() => null))) await fs.cp(samplePath, sample, { recursive: true, force: false });
  const statePath = path.join(root, 'projects.json');
  const state = await json(statePath, { folders: [], active: 'sample', settings: {} });
  const folders = () => [
    ...state.folders.filter(
      (f) =>
        typeof f?.id === 'string' &&
        /^[a-f0-9-]{36}$/.test(f.id) &&
        typeof f.root === 'string' &&
        typeof f.name === 'string',
    ),
    { id: 'sample', name: 'Daybreak', root: sample, sample: true },
  ];
  const lookup = (id) => {
    const folder = folders().find((f) => f.id === id);
    if (!folder) throw new Error('Open the folder first.');
    return folder;
  };
  let tail = Promise.resolve();
  const index = new Map();
  const sessionFile = (id) => path.join(root, (id === conversations.id ? conversations.id : lookup(id).id) + '.json');
  async function load(id) {
    await tail;
    const session = await json(sessionFile(id), { threads: [], notes: '' });
    if (!Array.isArray(session?.threads)) throw new Error('Could not read the saved conversations.');
    if (!index.has(id)) index.set(id, headings(session.threads));
    if (id === conversations.id) return { ...session, notes: '' };
    return session;
  }
  function save(file, data, onSaved) {
    const write = async () => {
      const text = JSON.stringify(typeof data === 'function' ? data() : data);
      const tmp = file + '.' + randomUUID() + '.tmp';
      try {
        await fs.writeFile(tmp, text, { mode: 0o600, flag: 'wx' });
        await fs.rename(tmp, file);
      } catch (error) {
        await fs.rm(tmp, { force: true }).catch(() => {});
        throw error;
      }
      onSaved?.();
    };
    const job = tail.then(write);
    tail = job.catch(() => {});
    return job;
  }
  return {
    state,
    folders,
    lookup,
    register(root) {
      const folder = folders().find((f) => f.root === root);
      if (folder) return folder.id;
      const id = randomUUID();
      state.folders.unshift({ id, root, name: path.basename(root) || root });
      return id;
    },
    persist: () => save(statePath, state),
    // Publish a new grant only after atomic replacement succeeds. Other
    // queued writes serialize the last committed preferences at write time.
    persistStandby: (next) =>
      save(
        statePath,
        () => ({ ...state, standby: next }),
        () => {
          state.standby = next;
        },
      ),
    load,
    async library() {
      await tail;
      // Keep only the sidebar labels in memory. Opening a folder reads its
      // full history separately. No project directories are opened here.
      const groups = [];
      for (const folder of [...folders(), conversations]) {
        if (!index.has(folder.id)) {
          // One unreadable inactive session should not block the workspace.
          // A direct load still reports the problem and preserves the file.
          await load(folder.id).catch(() => {});
        }
        groups.push({ ...folder, threads: index.get(folder.id) || [] });
      }
      return groups;
    },
    async save(id, data) {
      if (!Array.isArray(data?.threads) || (id !== conversations.id && typeof data.notes !== 'string')) {
        throw new Error('Invalid session data.');
      }
      const session = id === conversations.id ? { threads: data.threads, active: data.active } : data;
      return save(sessionFile(id), session, () => index.set(id, headings(session.threads)));
    },
    async forget(id) {
      const folder = lookup(id);
      if (folder.sample || state.active === id) throw new Error('Switch projects first.');
      state.folders = state.folders.filter((item) => item.id !== id);
      await tail;
      await fs.rm(path.join(root, folder.id + '.json'), { force: true });
      index.delete(id);
      await save(statePath, state);
    },
    flush: () => tail,
  };
}
module.exports = { openProfile };

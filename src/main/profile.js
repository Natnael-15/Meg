const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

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
  const folders = () => [...state.folders, { id: 'sample', name: 'Daybreak', root: sample, sample: true }];
  const lookup = (id) => {
    const folder = folders().find((f) => f.id === id);
    if (!folder || (folder.id !== 'sample' && !/^[a-f0-9-]{36}$/.test(id))) throw new Error('Open the folder first.');
    return folder;
  };
  let tail = Promise.resolve();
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
    async load(id) {
      await tail;
      return json(path.join(root, lookup(id).id + '.json'), { threads: [], notes: '' });
    },
    async save(id, data) {
      if (!Array.isArray(data?.threads) || typeof data.notes !== 'string') throw new Error('Invalid session data.');
      return save(path.join(root, lookup(id).id + '.json'), data);
    },
    async forget(id) {
      const folder = lookup(id);
      if (folder.sample || state.active === id) throw new Error('Switch projects first.');
      state.folders = state.folders.filter((item) => item.id !== id);
      await tail;
      await fs.rm(path.join(root, folder.id + '.json'), { force: true });
      await save(statePath, state);
    },
    flush: () => tail,
  };
}
module.exports = { openProfile };

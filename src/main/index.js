const { app, BrowserWindow, dialog, ipcMain, session, safeStorage } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { openProfile } = require('./profile');
const { createProject } = require('./project');
const { runTurn, remote } = require('./turn');
const { listModels, normalizeEndpoint } = require('./assistant');

const { createStandby } = require('./standby');
let standby;
const development = !app.isPackaged && process.argv.includes('--meg-dev');
const explicitProfile = app.commandLine.getSwitchValue('user-data-dir');
const home =
  (!app.isPackaged && process.env.MEG_TEST_HOME) ||
  (path.isAbsolute(explicitProfile) && explicitProfile) ||
  path.join(app.getPath('appData'), 'Meg Studio');
app.setPath('userData', home);
const LM = 'http://127.0.0.1:1234/v1';
const localCLI = path.join(os.homedir(), '.lmstudio', 'bin', process.platform === 'win32' ? 'lms.exe' : 'lms');
const validModels = (ids) => ids.filter((id) => !/(?:embedding|embed-text|^embed-|rerank)/i.test(id));
let win, profile, active, request, config, modelReady;
const projects = new Map();
const publish = (event) => {
  if (win && !win.isDestroyed()) win.webContents.send('meg:event', event);
};
const keyAvailable = () =>
  safeStorage.isEncryptionAvailable() &&
  (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
function publicConfig() {
  return {
    endpoint: config.endpoint,
    model: config.model,
    hasKey: !!config.apiKey,
    remote: remote(config.endpoint),
    encrypted: !!profile.state.settings?.secret,
  };
}
async function initModel() {
  const { endpoint, model, secret, offline } = profile.state.settings;
  let apiKey = '';
  if (secret && keyAvailable()) {
    try {
      apiKey = safeStorage.decryptString(Buffer.from(secret, 'base64'));
    } catch {
      /* prompt for a new key in settings */
    }
  }
  config = { endpoint: endpoint || LM, model: model || '', apiKey };
  if (endpoint || offline || (!app.isPackaged && process.env.MEG_NO_DISCOVERY)) return;
  for (const endpoint of [LM, 'http://127.0.0.1:11434/v1']) {
    const ids = await listModels({ endpoint }, AbortSignal.timeout(800)).catch(() => []);
    const model = validModels(ids)[0];
    if (model) {
      config = { endpoint, model };
      return;
    }
  }
}
function candidate({ endpoint, model, apiKey, clearKey }) {
  endpoint = normalizeEndpoint(endpoint);
  return {
    endpoint,
    model: model?.trim() || '',
    apiKey: apiKey?.trim() || (!clearKey && endpoint === config.endpoint ? config.apiKey : '') || '',
  };
}
function current(id) {
  if (id !== active || !projects.has(id)) throw new Error('This project is no longer active.');
  return projects.get(id);
}
async function select(id) {
  if (request) throw new Error('Stop the current response first.');
  const project = id === 'general' ? null : projects.get(id) || (await createProject(profile.lookup(id).root));
  const [snapshot, data, library] = await Promise.all([
    project?.snapshot() ?? null,
    profile.load(id),
    profile.library(),
  ]);
  if (project) projects.set(id, project);
  const previous = profile.state.active;
  profile.state.active = id;
  try {
    await profile.persist();
  } catch (error) {
    profile.state.active = previous;
    throw error;
  }
  active = id;
  return { id, snapshot, data, library };
}
async function confirm({ endpoint, sources, messages, summary }) {
  const files = sources.map((s) => s.path + ' · line ' + s.line + ' (' + s.text.length + ' characters)').join('\n');
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    title: 'Remote model',
    message: 'Send context to ' + new URL(endpoint).origin + '?',
    detail: [
      'Your request and ' + (messages.length - 1) + ' previous messages will leave this computer.',
      summary ? 'Project context and notes\n' + summary : '',
      files ? 'File contents\n' + files : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    buttons: ['Cancel', 'Send once'],
    defaultId: 0,
    cancelId: 0,
  });
  return response === 1;
}

const actions = {
  async boot() {
    let warning;
    await modelReady;
    const session = await select(profile.state.active).catch(async (e) => {
      warning = 'Could not reopen the previous folder. ' + e.message;
      return select('sample');
    });
    return {
      ...session,
      warning,
      config: publicConfig(),
      standby: standby.info(),
      localCLI: await fs
        .stat(localCLI)
        .then((s) => s.isFile())
        .catch(() => false),
    };
  },
  companionPrefs: (input) => standby.configure(input),
  companionWindows: () => standby.list(),
  companionTheme: (value) => standby.setTheme(value),
  quit: () => app.quit(),
  async open() {
    const { filePaths, canceled } = await dialog.showOpenDialog(win, {
      title: 'Open project',
      properties: ['openDirectory'],
    });
    if (canceled) return null;
    return select(profile.register(await fs.realpath(filePaths[0])));
  },
  select,
  async forget(id) {
    if (id === 'general') throw Error('Choose a project to forget.');
    await profile.forget(id);
    projects.delete(id);
    return profile.library();
  },
  // Inactive project chats remain manageable if a drive is disconnected.
  // Editing the sidebar never indexes files or selects that folder.
  async manageThread(owner, threadId, name) {
    if (owner === active) throw Error('Use the active conversation instead.');
    const data = await profile.load(owner);
    const thread = data.threads.find((t) => t.id === threadId);
    if (!thread) throw Error('This chat is no longer available.');
    if (name === null) {
      data.threads = data.threads.filter((t) => t.id !== threadId);
      if (data.active === threadId) data.active = '';
    } else if (typeof name === 'string' && name.trim() && name.length <= 100) {
      thread.title = name.trim();
      thread.renamed = true;
    } else throw Error('Choose a title of up to 100 characters.');
    await profile.save(owner, data);
    return profile.library();
  },
  save: (id, data) => profile.save(id, data),
  refresh: (id) => current(id).snapshot(),
  read: (id, file) => current(id).read(file),
  propose: (id, file, hash, text) => current(id).propose(file, hash, text),
  async decide(id, action, proposalId) {
    if (!['apply', 'reject', 'undo'].includes(action)) throw new Error('Unknown review decision.');
    return current(id)[action](proposalId);
  },
  async run(id, input) {
    if (request) throw new Error('A response is still running.');
    request = new AbortController();
    try {
      const result = await runTurn({
        project: id === 'general' && id === active ? null : current(id),
        config,
        input,
        signal: request.signal,
        confirm,
        onToken: (delta) => publish({ delta }),
      });
      return { ...result, sources: result.sources.map(({ path, line }) => ({ path, line })) };
    } catch (e) {
      if (request.signal.aborted || e.name === 'AbortError') return { cancelled: true };
      throw e;
    } finally {
      request = null;
    }
  },
  stop() {
    request?.abort();
  },
  async test(id) {
    if (request) throw new Error('Wait for the current request to finish.');
    const { runCheck } = require('./check');
    request = new AbortController();
    try {
      return await runCheck({
        project: current(id),
        signal: request.signal,
        async confirm({ root, script }) {
          const { response } = await dialog.showMessageBox(win, {
            type: 'warning',
            title: 'Run project tests',
            message: 'Run npm test in this folder?',
            detail:
              root +
              '\n\n' +
              script +
              '\n\nThis runs project code with your account’s permissions. It can change files or use the network. Only continue if you trust the project. Pretest and posttest hooks are skipped.',
            buttons: ['Cancel', 'Run tests'],
            defaultId: 0,
            cancelId: 0,
          });
          return response === 1;
        },
      });
    } catch (e) {
      if (e.name === 'AbortError') return { cancelled: true };
      throw e;
    } finally {
      request = null;
    }
  },
  async models(input) {
    return validModels(await listModels(candidate(input)));
  },
  async startLocal() {
    await promisify(execFile)(localCLI, ['server', 'start', '--bind', '127.0.0.1', '--port', '1234'], {
      timeout: 60000,
      windowsHide: true,
    });
  },
  async configure(input) {
    const next = candidate(input);
    if (next.model && remote(next.endpoint) && !next.apiKey)
      throw new Error('Enter your API key to use this remote server.');
    const secret = next.apiKey && keyAvailable() ? safeStorage.encryptString(next.apiKey).toString('base64') : '';
    profile.state.settings = { endpoint: next.endpoint, model: next.model, secret, offline: !next.model };
    await profile.persist();
    config = next;
    standby.clearTarget();
    return publicConfig();
  },
  async exportMarkdown(text) {
    const { filePath, canceled } = await dialog.showSaveDialog(win, {
      title: 'Save Markdown',
      defaultPath: 'Meg-handoff.md',
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (canceled || !filePath) return false;
    if (!filePath.toLowerCase().endsWith('.md')) throw new Error('Choose a .md file.');
    await fs.writeFile(filePath, text, 'utf8');
    return true;
  },
  window(action) {
    if (action === 'minimize') win.minimize();
    if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
    if (action === 'close') win.close();
  },
};
function createWindow() {
  win = new BrowserWindow({
    show: false,
    width: 1360,
    height: 870,
    minWidth: 820,
    minHeight: 560,
    backgroundColor: '#faf9f6',
    title: 'Meg',
    titleBarStyle: 'hidden',
    frame: process.platform === 'darwin',
    trafficLightPosition: { x: 15, y: 19 },
    icon: path.join(__dirname, '../../build/icons/meg-icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.removeMenu();
  win.once('ready-to-show', () => win?.show());
  win.on('close', standby.close);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => {
    request?.abort();
    win = null;
  });
  return load(win);
}
function load(window) {
  if (development) return window.loadURL('http://127.0.0.1:5173');
  return window.loadFile(path.join(__dirname, '../../dist/renderer/index.html'));
}
async function start() {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, reply) => reply(false));
  profile = await openProfile(
    path.join(home, 'projects'),
    path.join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'sample', 'Daybreak'),
  );
  // Let the opening scene paint while the local server list is loading.
  modelReady = initModel();
  standby = createStandby({ getWindow: () => win, getConfig: () => config, profile, publish, load });
  for (const [method, handler] of Object.entries(actions)) {
    ipcMain.handle('meg:' + method, async (event, ...args) => {
      if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame)
        return { error: 'Invalid window.' };
      try {
        return { value: await handler(...args) };
      } catch (e) {
        return { error: e.message || 'An unexpected error occurred.' };
      }
    });
  }
  await createWindow();
  app.on('activate', () => {
    if (!win) createWindow();
    else standby.restore();
  });
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    standby?.restore();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') profile?.flush().finally(() => app.quit());
  });
  app
    .whenReady()
    .then(start)
    .catch((e) => {
      dialog.showErrorBox('Meg could not start', e.message);
      app.quit();
    });
}

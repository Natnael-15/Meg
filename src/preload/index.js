const { contextBridge, ipcRenderer } = require('electron');
const methods = [
  'boot',
  'companionPrefs',
  'companionTheme',
  'companionWindows',
  'quit',
  'open',
  'select',
  'forget',
  'manageThread',
  'save',
  'refresh',
  'read',
  'propose',
  'decide',
  'run',
  'stop',
  'models',
  'configure',
  'startLocal',
  'test',
  'exportMarkdown',
  'window',
];
const api = { platform: process.platform };
for (const name of methods) {
  api[name] = async (...args) => {
    const response = await ipcRenderer.invoke('meg:' + name, ...args);
    if (response.error) throw new Error(response.error);
    return response.value;
  };
}
api.subscribe = (callback) => {
  const listener = (_, event) => callback(event);
  ipcRenderer.on('meg:event', listener);
  return () => ipcRenderer.removeListener('meg:event', listener);
};
contextBridge.exposeInMainWorld('meg', api);

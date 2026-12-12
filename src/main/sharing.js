const { desktopCapturer, ipcMain, session, nativeImage } = require('electron');
const { randomUUID } = require('node:crypto');

// The picker enumerates titles, never thumbnails. Only a selected window
// can issue a short-lived frame request on the dedicated overlay session.
function sharing({ getWindow, getPet, valid }) {
  let target,
    pending,
    choices = new Map();
  const partition = 'companion';
  session.fromPartition(partition).setPermissionRequestHandler((wc, kind, reply, details) => {
    reply(!!pending && wc === getPet()?.webContents && kind === 'media' && details.mediaTypes?.length === 0);
  });
  const enumerate = async () => {
    const exclude = [getWindow(), getPet()].filter((w) => w && !w.isDestroyed()).map((w) => w.getMediaSourceId());
    const sources = await desktopCapturer.getSources({
      types: ['window'],
      thumbnailSize: { width: 0, height: 0 },
      fetchWindowIcons: false,
    });
    return sources.filter((s) => s.id.startsWith('window:') && s.name.trim() && !exclude.includes(s.id));
  };
  async function list() {
    const candidates = await enumerate();
    const counts = new Map();
    for (const { name } of candidates) counts.set(name, (counts.get(name) || 0) + 1);
    choices = new Map(candidates.map(({ name, id }) => [randomUUID(), { name, id, duplicate: counts.get(name) > 1 }]));
    return [...choices].map(([token, s]) => ({
      token,
      name: s.name,
      duplicate: s.duplicate,
      selected: s.id === target?.id && s.name === target?.name,
    }));
  }
  function select(token) {
    if (token && (!choices.has(token) || choices.get(token).duplicate)) throw Error('Choose a uniquely titled window.');
    target = choices.get(token);
    choices.clear();
    pending?.finish();
  }
  function capture(id, signal) {
    return new Promise((resolve, reject) => {
      const pet = getPet();
      if (!pet || pending || signal.aborted || id !== target?.id) return reject(Error('Sharing is off.'));
      const ticket = randomUUID();
      const cancel = () => finish();
      const timer = setTimeout(cancel, 7500);
      function finish(bytes) {
        signal.removeEventListener('abort', cancel);
        clearTimeout(timer);
        pending = null;
        if (bytes?.length && bytes.length < 4000000) resolve(Buffer.from(bytes));
        else {
          if (!pet.isDestroyed()) pet.webContents.send('companion:cancel');
          reject(Error('Cannot read the selected window. Keep it visible.'));
        }
      }
      pending = { ticket, finish };
      signal.addEventListener('abort', cancel, { once: true });
      pet.webContents.send('companion:sample', { id, ticket });
    });
  }
  ipcMain.on('companion:frame', (e, frame) => {
    if (valid(e) && pending && pending.ticket === frame?.ticket) pending.finish(frame.bytes);
  });
  function preview(bytes) {
    const image = nativeImage.createFromBuffer(bytes);
    if (image.isEmpty()) throw Error('No image received.');
    return image.resize({ width: 24, height: 16, quality: 'good' }).toBitmap();
  }
  return {
    list,
    select,
    enumerate,
    preview,
    capture,
    partition,
    get target() {
      return target;
    },
  };
}
module.exports = { sharing };

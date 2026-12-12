/* global window, document, navigator */
const { contextBridge, ipcRenderer } = require('electron');

// Only the isolated preload sees the source ID or image bytes. Decode a
// single frame, close the native track immediately, never create a file.
let active;
function release() {
  if (!active) return;
  clearTimeout(active.timer);
  active.stream?.getTracks().forEach((t) => t.stop());
  if (active.video) active.video.srcObject = null;
  active = null;
}
ipcRenderer.on('companion:cancel', release);
ipcRenderer.on('companion:sample', async (_, { id, ticket }) => {
  release();
  const capture = {};
  active = capture;
  const send = (payload) => ipcRenderer.send('companion:frame', { ticket, ...payload });
  capture.timer = setTimeout(() => {
    release();
    send({ error: true });
  }, 6500);
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: id,
          maxWidth: 896,
          maxHeight: 560,
          maxFrameRate: 5,
        },
      },
    });
    if (active !== capture) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    capture.stream = stream;
    const video = document.createElement('video');
    capture.video = video;
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    if (active !== capture) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(896 / video.videoWidth, 560 / video.videoHeight, 1);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    if (canvas.width < 40 || canvas.height < 24) throw Error('Empty source');
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (active === capture) send({ bytes });
    canvas.width = canvas.height = 0;
  } catch {
    if (active === capture) send({ error: true });
  } finally {
    if (active === capture) release();
  }
});
window.addEventListener('pagehide', release);

contextBridge.exposeInMainWorld('companion', {
  send: (name, value) => ipcRenderer.send('companion:command', name, value),
  subscribe(callback) {
    const listener = (_, event) => callback(event);
    ipcRenderer.on('companion:update', listener);
    return () => ipcRenderer.removeListener('companion:update', listener);
  },
});

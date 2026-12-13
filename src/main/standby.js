const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, screen, powerMonitor, shell } = require('electron');
const path = require('node:path');
const { layout, Stroll } = require('./roaming');
const { createObserver, eligible } = require('./observer');
const { sharing } = require('./sharing');
const { preferences, providers } = require('./companion-preferences');
const { validReferenceLink } = require('./scene-transport');

function createStandby({ getWindow, getConfig, profile, publish, load }) {
  let options = preferences(profile.state.standby);
  let saving = false;
  let pet,
    tray,
    steps,
    watcher,
    proposal,
    theme = 'day';
  let quitting = false,
    returning = false,
    locked = false,
    expanded = false,
    engaged = false,
    reduced = false;
  let timer,
    exitTimer,
    hideTimer,
    popTimer,
    firstVisit = true,
    started = false,
    frozen = false;
  let lastLocation,
    lastMove,
    reply,
    status = {};
  const valid = (e) =>
    pet && !pet.isDestroyed() && e.sender === pet.webContents && e.senderFrame === pet.webContents.mainFrame;
  const share = sharing({ getWindow, getPet: () => pet, valid });
  const info = () => ({ ...options, target: share.target?.name || '', canSee: eligible(getConfig()) });
  const push = () => publish({ standby: info() });
  const send = (event) => {
    if (pet && !pet.isDestroyed()) pet.webContents.send('companion:update', event);
  };
  const emit = (fields) => {
    status = { ...status, ...fields };
    send({ state: status });
    tray?.setToolTip(status.watching ? 'Meg · Observing one window' : 'Meg · Standby');
  };
  async function configure(input) {
    if (saving) throw Error('Please wait for settings to finish saving.');
    if (pet && !returning) throw Error('Return to the workspace first.');
    const next = preferences({ ...options, ...input });
    if (input.token && (!eligible(getConfig()) || !next.enabled))
      throw Error('Choose a local vision model before sharing a window.');
    if (!next.enabled) share.select(null);
    else if (input.token !== undefined) share.select(input.token);
    // Revocations take effect immediately, even when disk writes fail.
    if (!next.enabled) options.enabled = false;
    if (next.lookup === 'off' || (next.lookup === 'ask' && options.lookup === 'auto')) options.lookup = next.lookup;
    if (next.period === 0) options.period = 0;
    saving = true;
    try {
      await profile.persistStandby(next);
      options = next;
      return info();
    } catch {
      share.select(null);
      profile.state.standby = options;
      throw Error('Couldn’t save settings. Sharing was cleared. Check your storage and try again.');
    } finally {
      saving = false;
      push();
    }
  }
  function clearTarget() {
    share.select(null);
    push();
  }
  function respondToLookup(allowed) {
    if (!proposal) return;
    const { timer, resolve } = proposal;
    clearTimeout(timer);
    proposal = null;
    emit({ topic: null });
    resolve(allowed);
  }
  function approveTopic(topic, kind) {
    return new Promise((resolve) => {
      proposal = { resolve, timer: setTimeout(() => respondToLookup(false), 25000) };
      emit({ topic, provider: providers[kind] });
      bubble(true);
      send({ attention: options.chime });
    });
  }
  function place() {
    if (!pet || pet.isDestroyed()) return;
    const next = layout(steps, steps.area, expanded);
    const b = next.bounds,
      old = lastLocation;
    if (!old || old.bounds.x !== b.x || old.bounds.y !== b.y || old.bounds.width !== b.width) pet.setBounds(b, false);
    if (
      !old ||
      next.left !== old.left ||
      next.top !== old.top ||
      old.bounds.width !== b.width ||
      next.below !== old.below
    ) {
      send({ placement: { left: next.left, top: next.top, below: next.below, expanded } });
    }
    lastLocation = next;
  }
  function bubble(value, auto = false) {
    if (!pet || returning) return;
    clearTimeout(hideTimer);
    clearTimeout(popTimer);
    if (!value) {
      respondToLookup(false);
      send({ closing: true });
      popTimer = setTimeout(
        () => {
          expanded = false;
          engaged = false;
          place();
        },
        reduced ? 0 : 165,
      );
      return;
    }
    steps.stop();
    expanded = true;
    place();
    send({ closing: false });
    if (auto)
      hideTimer = setTimeout(() => {
        if (!engaged) bubble(false);
      }, 12500);
  }
  function show(result, auto = false) {
    if (!pet || locked || returning) return;
    reply = result;
    bubble(true, auto);
    emit({ reply: result, hint: false });
    if (result.text) send({ speaking: true, attention: options.chime });
  }
  function tick() {
    clearTimeout(timer);
    if (!pet || returning || locked || !started) return;
    const point = screen.getCursorScreenPoint();
    const area = steps.mode === 'drag' ? screen.getDisplayNearestPoint(point).workArea : steps.area;
    const motion = steps.tick({
      now: Date.now(),
      point,
      area,
      still: reduced,
      moving: options.roam && !frozen,
      hold: expanded,
    });
    place();
    const rounded = { ...motion, lookX: +motion.lookX.toFixed(1), lookY: +motion.lookY.toFixed(1) };
    const key = JSON.stringify(rounded);
    if (lastMove !== key) {
      lastMove = key;
      send({ motion: rounded });
    }
    // A parked companion is woken by input or a display change. Avoid
    // polling the cursor while she's asleep.
    if (steps.mode === 'idle' && frozen) return;
    const delay = steps.mode === 'idle' ? (reduced ? 950 : 240) : steps.mode === 'walk' ? 32 : 16;
    timer = setTimeout(tick, delay);
  }
  function toggleSound() {
    options.chime = !options.chime;
    profile.state.standby = options;
    profile.persist().catch(() => {});
    emit({ chime: options.chime });
  }
  function pause(value) {
    respondToLookup(false);
    watcher?.pause(value);
    if (value) {
      emit({ reply: null });
      reply = null;
    }
  }
  function quiet() {
    respondToLookup(false);
    watcher?.quiet(!status.quietUntil);
  }
  function hold() {
    frozen = !frozen;
    steps?.stop();
    emit({ frozen });
    if (frozen) send({ speaking: false });
    tick();
  }
  function menu() {
    const entries = [
      { label: 'Open Meg', click: restore },
      { label: 'Stay put', type: 'checkbox', checked: frozen, click: hold },
      { label: 'Sound', type: 'checkbox', checked: options.chime, click: toggleSound },
      ...(share.target && options.period
        ? [{ label: status.quietUntil ? 'End quiet time' : 'Quiet for 30 minutes', click: quiet }]
        : []),
      {
        label: 'Pass clicks through Meg',
        type: 'checkbox',
        checked: !!status.pass,
        click: () => {
          const pass = !status.pass;
          if (pass) {
            bubble(false);
            pause(true);
          }
          pet?.setIgnoreMouseEvents(pass);
          emit({ pass });
        },
      },
    ];
    if (share.target)
      entries.push({
        label: watcher?.isPaused() ? 'Resume observation' : 'Pause observation',
        click: () => pause(!watcher?.isPaused()),
      });
    entries.push({ type: 'separator' }, { label: 'Quit Meg', click: () => app.quit() });
    return Menu.buildFromTemplate(entries);
  }
  function cleanup() {
    clearTimeout(timer);
    clearTimeout(hideTimer);
    clearTimeout(popTimer);
    clearTimeout(exitTimer);
    watcher?.stop();
    watcher = null;
    respondToLookup(false);
    if (share.target) clearTarget();
    tray?.destroy();
    tray = null;
    const window = pet;
    pet = null;
    if (window && !window.isDestroyed()) window.destroy();
    status = {};
    reply = null;
    started = false;
    returning = false;
    expanded = false;
    engaged = false;
    lastLocation = lastMove = null;
  }
  function resetWindow() {
    const win = getWindow();
    if (win && !win.isDestroyed() && !quitting) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      push();
      publish({ transition: 'return' });
    }
  }
  function restore() {
    if (!pet) {
      resetWindow();
      return;
    }
    if (returning) return;
    returning = true;
    watcher?.stop();
    respondToLookup(false);
    clearTarget();
    emit({ leaving: true, watching: false });
    resetWindow();
    exitTimer = setTimeout(cleanup, reduced ? 0 : 320);
  }
  function ready() {
    if (!pet || started || returning) return;
    clearTimeout(exitTimer);
    const win = getWindow();
    if (!win || win.isDestroyed()) return cleanup();
    started = true;
    emit({
      watching: !!share.target,
      kind: options.kind,
      theme,
      target: share.target?.name || '',
      chime: options.chime,
      thinking: false,
      model: eligible(getConfig()),
      frozen,
      roam: options.roam,
      period: options.period,
      hint: firstVisit && !share.target,
    });
    place();
    const overlay = pet;
    function reveal() {
      if (pet !== overlay || returning || locked) return;
      win.hide();
      publish({ transition: 'hidden' });
      pet.showInactive();
      send({ arrive: true });
      watcher = createObserver({
        config: getConfig(),
        options,
        enumerate: share.enumerate,
        capture: share.capture,
        target: share.target,
        preview: share.preview,
        update: (fields) => {
          emit(fields);
          if (fields.watching === false) respondToLookup(false);
        },
        show,
        approveTopic,
        revoke: clearTarget,
        idle: () =>
          !locked && !status.pass && !expanded && steps.mode !== 'drag' && powerMonitor.getSystemIdleTime() < 1200,
      });
      tick();
      if (firstVisit && !share.target) {
        firstVisit = false;
        setTimeout(() => {
          if (pet === overlay && !expanded && !returning && !locked && !reply) bubble(true, true);
        }, 660);
      }
    }
    publish({ transition: 'depart' });
    setTimeout(reveal, reduced ? 10 : 295);
  }
  function close(event) {
    if (saving && !quitting) {
      event.preventDefault();
      profile.flush().then(() => {
        const win = getWindow();
        if (win && !win.isDestroyed() && !quitting) win.close();
      });
      return;
    }
    if (quitting || !options.enabled || locked) return;
    event.preventDefault();
    if (pet) {
      if (returning) cleanup();
      else return;
    }
    const win = getWindow(),
      area = screen.getDisplayMatching(win.getBounds()).workArea;
    steps = new Stroll(area);
    frozen = false;
    const icon = nativeImage
      .createFromPath(path.join(__dirname, '../../build/icons/meg-icon.png'))
      .resize({ width: 24, height: 24 });
    try {
      tray = new Tray(icon);
      tray.setToolTip('Meg · Standby');
      tray.on('click', restore);
      tray.on('right-click', () => tray?.popUpContextMenu(menu()));
      pet = new BrowserWindow({
        ...layout(steps, area, false).bounds,
        transparent: true,
        frame: false,
        hasShadow: false,
        resizable: false,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        show: false,
        title: 'Meg companion',
        backgroundColor: '#00000000',
        webPreferences: {
          partition: share.partition,
          preload: path.join(__dirname, '../preload/companion.js'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          autoplayPolicy: 'no-user-gesture-required',
        },
      });
      const overlay = pet;
      pet.setAlwaysOnTop(true, 'floating');
      pet.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      pet.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      pet.webContents.on('will-navigate', (e) => e.preventDefault());
      pet.on('close', (e) => {
        if (!quitting) {
          e.preventDefault();
          restore();
        }
      });
      const fallback = () => {
        if (pet !== overlay || quitting) return;
        cleanup();
        resetWindow();
        publish({ standbyError: 'Could not start the desktop companion.' });
      };
      pet.webContents.on('render-process-gone', fallback);
      exitTimer = setTimeout(fallback, 10000);
      load(pet).catch(fallback);
    } catch {
      cleanup();
      resetWindow();
      publish({ standbyError: 'Could not open the desktop companion.' });
    }
  }
  ipcMain.on('companion:command', (event, name, value) => {
    if (!valid(event) || returning || locked) return;
    if (name === 'ready') {
      reduced = !!value;
      ready();
      return;
    }
    if (!started) return;
    switch (name) {
      case 'restore':
        restore();
        break;
      case 'menu':
        menu().popup({ window: pet });
        break;
      case 'open':
        bubble(true);
        break;
      case 'hide':
        bubble(false);
        break;
      case 'engage':
        engaged = true;
        break;
      case 'drag': {
        clearTimeout(popTimer);
        clearTimeout(hideTimer);
        expanded = false;
        engaged = false;
        place();
        respondToLookup(false);
        steps.dragStart(screen.getCursorScreenPoint(), Date.now());
        tick();
        break;
      }
      case 'drop':
        steps.dragEnd(Date.now(), reduced);
        tick();
        break;
      case 'hold':
        hold();
        break;
      case 'quiet':
        quiet();
        break;
      case 'chime':
        toggleSound();
        break;
      case 'pause':
        if (share.target) pause(!watcher?.isPaused());
        break;
      case 'stop':
        respondToLookup(false);
        watcher?.cancel();
        break;
      case 'look':
        if (share.target && !watcher?.isPaused()) watcher?.run();
        break;
      case 'ask':
        if (typeof value === 'string' && value.trim()) watcher?.run(value.trim().slice(0, 500));
        break;
      case 'approve':
        respondToLookup(value === true);
        break;
      case 'citation':
        if (reply?.link && validReferenceLink(reply.source, reply.link)) shell.openExternal(reply.link).catch(() => {});
        break;
    }
  });
  function lock() {
    locked = true;
    if (pet) {
      pause(true);
      restore();
    }
    clearTarget();
  }
  powerMonitor.on('lock-screen', lock);
  powerMonitor.on('suspend', lock);
  powerMonitor.on('unlock-screen', () => {
    locked = false;
  });
  powerMonitor.on('resume', () => {
    locked = false;
  });
  screen.on('display-removed', () => {
    if (pet) {
      steps = new Stroll(screen.getPrimaryDisplay().workArea);
      tick();
    }
  });
  screen.on('display-metrics-changed', () => {
    if (pet) {
      steps.area = screen.getDisplayMatching(pet.getBounds()).workArea;
      tick();
    }
  });
  app.on('before-quit', () => {
    quitting = true;
    cleanup();
  });
  return {
    info,
    list: share.list,
    configure,
    clearTarget,
    restore,
    close,
    setTheme: (value) => {
      theme = value === 'night' ? 'night' : 'day';
    },
  };
}
module.exports = { createStandby, preferences };

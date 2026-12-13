import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { api, commands, IconButton, mac, Mark, Modal, modelName } from './ui';
import { Settings } from './Settings';
import { Sidebar, Titlebar, Finder, Projects, Guide } from './Navigation';
import Composer from './Composer';
import { Conversation } from './Chat';
import { CompanionSettings } from './CompanionSettings';
import { Presence } from './motion';
import { Inspector } from './Inspector';

export default function App() {
  const memory = useRef(new Map());
  const [session, setSession] = useState(null);
  const [standby, setStandby] = useState({});
  const [config, setConfig] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!api) {
      setError('Launch the Meg desktop app with npm start.');
      return;
    }
    api
      .boot()
      .then((value) => {
        api.companionTheme?.(document.documentElement.dataset.theme);
        setStandby(value.standby || {});
        setConfig(value.config);
        setSession(value);
      })
      .catch((e) => setError(e.message));
  }, []);
  if (!session)
    return (
      <div className="startup">
        <Mark />
        {error ? (
          <>
            <p>{error}</p>
            <button className="primary" onClick={() => location.reload()}>
              Reload
            </button>
          </>
        ) : (
          'Opening Meg…'
        )}
      </div>
    );
  return <Workspace key={session.id} {...{ session, setSession, config, setConfig, memory, standby, setStandby }} />;
}

function Workspace({ session, setSession, config, setConfig, memory, standby, setStandby }) {
  const { id, data } = session;
  const [snapshot, setSnapshot] = useState(session.snapshot);
  const [scratch] = useState(() => {
    if (!memory.current.has(id)) memory.current.set(id, { drafts: new Map(), reviews: [] });
    return memory.current.get(id);
  });
  const [threads, setThreads] = useState(data.threads);
  const [active, setActive] = useState(data.active || '');
  const [notes, setNotes] = useState(data.notes);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('collapse') === 'true');
  const [panel, setPanel] = useState(null);
  const [modal, setModal] = useState(standby.setupComplete === false ? 'welcome' : null);
  const [confirmation, setConfirmation] = useState(null);
  const [notice, setNotice] = useState(session.warning);
  const [text, setText] = useState('');
  const [pins, setPins] = useState([]);
  const [mode, setMode] = useState(config.model ? 'ask' : 'search');
  const [working, setWorking] = useState(false);
  const [testing, setTesting] = useState(false);
  const [check, setCheck] = useState(scratch.check);
  const [stream, setStream] = useState(null);
  const [partial, setPartial] = useState('');
  const input = useRef(null);
  const thread = threads.find((t) => t.id === active);
  const home = !thread && !stream;
  const hidden = collapsed;
  const busy = !!stream || working || testing;
  function review(proposal) {
    const existing = scratch.reviews.find((p) => p.id === proposal.id);
    if (!existing) scratch.reviews.unshift(proposal);
    else if (proposal.state) Object.assign(existing, proposal);
    scratch.reviews.length = Math.min(scratch.reviews.length, 64);
    setPanel({ view: 'Review', proposal: existing || proposal });
  }
  const openSource = (source) => setPanel({ view: 'Source', source });
  function openPanel(view) {
    if (view === 'Changes' || view === 'Files') refresh();
    setPanel((prev) => (prev?.view === view ? null : { view }));
  }
  const close = () => setModal(null);
  const notify = (message) => setNotice(message);
  const focus = () => requestAnimationFrame(() => input.current?.focus());
  const messages = thread?.messages || [];
  const visible = stream
    ? [
        ...stream.previous,
        stream.user,
        { role: 'assistant', text: partial, streaming: true, engine: stream.engine, status: stream.status },
      ]
    : messages;

  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.standby) setStandby(event.standby);
        if (event.standbyError) setNotice(event.standbyError);
        if (event.transition) document.documentElement.dataset.trip = event.transition;
        if (event.delta) setPartial((prev) => prev + event.delta);
      }),
    [setStandby],
  );
  useEffect(() => {
    // File contents, staged diffs and undo handles are deliberately session-only.
    const saved = threads.map((t) => ({
      ...t,
      messages: t.messages.map((m) =>
        m.proposal
          ? {
              ...m,
              text: m.proposal.path + ' · ' + (m.proposal.state || 'Edit preview expired') + '.',
              proposal: undefined,
            }
          : m,
      ),
    }));
    api
      .save(id, { threads: saved, active, notes })
      .catch((e) => setNotice('Could not save this session. ' + e.message));
  }, [active, threads, notes, id]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5400);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const onKey = (e) => {
      if (modal || confirmation) return;
      if (e.key === 'Escape') {
        if (stream || testing) api.stop();
        else setPanel(null);
        return;
      }
      if (!e.ctrlKey && !e.metaKey) return;
      const action = {
        k: () => setModal('search'),
        n: newChat,
        b: toggleBar,
        o: () => chooseProject(),
        ',': () => setModal('settings'),
      }[e.key.toLowerCase()];
      if (action) {
        e.preventDefault();
        action();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const refresh = async () => {
    try {
      setSnapshot(await api.refresh(id));
    } catch (e) {
      notify(e.message);
    }
  };
  function toggleBar() {
    localStorage.setItem('collapse', String(!collapsed));
    setCollapsed(!collapsed);
  }
  function changeThread(next) {
    if (busy) return;
    setText('');
    setPins([]);
    setActive(next);
    setPanel(null);
    setNotice('');
    setMode(config.model ? 'ask' : 'search');
    focus();
  }
  function newChat() {
    changeThread('');
  }
  async function chooseProject(next) {
    if (busy) return;
    close();
    if (next === id) return;
    setWorking(true);
    try {
      const result = next ? await api.select(next) : await api.open();
      if (result && result.id !== id) setSession({ ...result, localCLI: session.localCLI });
      else if (result) setSnapshot(result.snapshot);
    } catch (e) {
      notify(e.message);
    } finally {
      setWorking(false);
    }
  }
  function askDelete(target) {
    setConfirmation({
      label: 'Delete chat?',
      message: 'Remove “' + target.title + '” from this project’s history?',
      action: 'Delete chat',
      run: () => {
        setThreads(threads.filter((t) => t.id !== target.id));
        if (active === target.id) newChat();
      },
    });
  }
  function forget(folder) {
    close();
    setConfirmation({
      label: 'Forget project?',
      message: 'Remove ' + folder.name + ' and delete its local Meg chats and notes? Your project files stay in place.',
      action: 'Forget project',
      run: async () => {
        try {
          setSession({ ...session, folders: await api.forget(folder.id) });
          memory.current.delete(folder.id);
        } catch (e) {
          notify(e.message);
        }
      },
    });
  }
  function choose(next) {
    if (next !== 'search' && !config.model) {
      setModal('settings');
      return;
    }
    setMode(next);
    if (next === 'edit' && pins.length !== 1) setPanel({ view: 'Files' });
    else focus();
  }
  function pin(path) {
    if (pins.includes(path)) setPins(pins.filter((p) => p !== path));
    else if (mode === 'edit') setPins([path]);
    else if (pins.length >= 4) notify('You can pin up to four files. Unpin a file to make room.');
    else setPins([...pins, path]);
    focus();
  }
  function edit(path) {
    setPins([path]);
    setMode('edit');
    focus();
  }
  async function send(query, action, files = [], retry = false) {
    if (busy || !query.trim()) return;
    if (action === 'edit' && files.length !== 1) {
      notify('Pin one file to edit.');
      setPanel({ view: 'Files' });
      return;
    }
    if (['ask', 'edit'].includes(action) && !config.model) {
      setModal('settings');
      return;
    }
    const command = commands.find((c) => c.id === action);
    const engine = command?.label || (action === 'search' ? 'Project search' : modelName(config));
    const user = { role: 'user', text: query.trim(), pins: files, mode: action };
    const previous = retry ? messages.slice(0, -2) : messages;
    const status =
      action === 'edit' ? 'Preparing a diff' : action === 'ask' ? 'Working with ' + engine : 'Checking files';
    setStream({ previous, user, engine, status });
    setPartial('');
    if (!command && !retry) setText('');
    const history = previous.slice(-6).map((m) => ({ role: m.role, content: m.text }));
    let answer;
    try {
      const result = await api.run(id, { mode: action, query: user.text, history, pins: files, notes });
      if (result.cancelled) {
        if (!retry && !command) setText((current) => current || query);
        notify('Request stopped.');
        return;
      }
      setSnapshot(result.snapshot);
      const status =
        action === 'handoff' && check
          ? '\n\n**Last test run** · npm test ' + (check.passed ? 'passed' : 'failed') + ' at ' + check.time + '.'
          : '';
      answer = {
        role: 'assistant',
        text: result.text + status,
        sources: result.sources,
        proposal: result.proposal,
        engine,
      };
      if (result.proposal) review(result.proposal);
    } catch (e) {
      answer = { role: 'assistant', text: e.message, error: true, engine };
    } finally {
      setStream(null);
      setPartial('');
      focus();
    }
    const updated = {
      id: thread?.id || crypto.randomUUID(),
      title: thread?.title || command?.label || user.text.replace(/\s+/g, ' ').slice(0, 68),
      messages: [...previous, user, answer],
    };
    setThreads((prev) => [updated, ...prev.filter((t) => t.id !== updated.id)]);
    setActive(updated.id);
  }
  async function test() {
    if (busy) return;
    setTesting(true);
    try {
      const result = await api.test(id);
      if (result.cancelled) {
        notify('Test run cancelled.');
        return;
      }
      scratch.check = { ...result, time: new Date().toLocaleTimeString() };
      setCheck(scratch.check);
      notify(result.passed ? 'Tests passed.' : 'Tests failed. See the project output.');
      await refresh();
    } catch (e) {
      notify(e.message);
    } finally {
      setTesting(false);
    }
  }
  function explain() {
    if (busy || text.trim()) {
      notify('Finish your current message first.');
      return;
    }
    if (!config.model) {
      setModal('settings');
      return;
    }
    setMode('ask');
    setText(
      'Help me diagnose this npm test output. Identify the likely cause and suggest a focused fix.\n\n' +
        check.output.slice(-4000),
    );
    focus();
  }
  async function decide(action, proposal) {
    try {
      await api.decide(id, action, proposal.id);
      const state = { apply: 'Applied', undo: 'Undone', reject: 'Rejected' }[action];
      const next = { ...proposal, state };
      setThreads((list) =>
        list.map((t) => ({
          ...t,
          messages: t.messages.map((m) =>
            m.proposal?.id === next.id ? { ...m, proposal: next, text: state + ' · ' + next.path } : m,
          ),
        })),
      );
      review(next);
      notify(state + ' · ' + proposal.path);
      if (action !== 'reject') await refresh();
    } catch (e) {
      notify(e.message);
    }
  }
  async function exportText(content) {
    try {
      if (await api.exportMarkdown(content)) notify('Markdown saved.');
    } catch (e) {
      notify(e.message);
    }
  }
  return (
    <div className={'shell ' + (mac ? 'mac ' : '') + (panel ? 'with-pane ' : '') + (hidden ? 'collapsed' : '')}>
      <Presence>
        {!hidden && (
          <Sidebar
            {...{
              threads,
              snapshot,
              active,
              config,
              newChat,
              changeThread,
              setModal,
              openPanel,
              panel,
              askDelete,
              busy,
            }}
            collapse={toggleBar}
          />
        )}
      </Presence>
      <div className="workspace">
        <Titlebar
          {...{ hidden, snapshot, setModal, busy, standby }}
          toggleStandby={async () => {
            try {
              await api.companionPrefs({ enabled: !standby.enabled });
              notify(standby.enabled ? 'Standby off.' : 'Standby on. Close Meg to bring her onto your desktop.');
            } catch (e) {
              notify(e.message);
            }
          }}
          sample={id === 'sample'}
          expand={toggleBar}
          open={() => chooseProject()}
        />
        <div className="body">
          <main className={home ? 'home' : 'chat'}>
            {home && <div className="landscape" aria-hidden="true" />}
            {!home && (
              <Conversation
                key={active}
                messages={visible}
                {...{ openSource, review, busy, exportText }}
                retry={(m) => send(m.text, m.mode, m.pins, true)}
              />
            )}
            <div className="composer-area">
              {home && (
                <h1>
                  What are we <em>building?</em>
                </h1>
              )}
              <Composer
                {...{ home, input, mode, choose, text, setText, pins, pin, send, config }}
                busy={busy}
                stop={() => api.stop()}
                settings={() => setModal('settings')}
                files={() => setPanel({ view: 'Files' })}
              />
            </div>
          </main>
          <Presence>
            {panel && (
              <Inspector
                {...{
                  panel,
                  setPanel,
                  snapshot,
                  id,
                  openSource,
                  pin,
                  pins,
                  notes,
                  refresh,
                  review,
                  decide,
                  notify,
                  edit,
                  busy,
                  scratch,
                  testing,
                  test,
                  check,
                  explain,
                }}
                canEdit={!!config.model}
                saveNotes={setNotes}
              />
            )}
          </Presence>
        </div>
      </div>
      <Presence>
        {(modal === 'welcome' || modal === 'standby' || modal === 'sharing') && (
          <CompanionSettings
            {...{ standby, config, close }}
            welcome={modal === 'welcome'}
            showSharing={modal === 'sharing'}
            settings={() => setModal('standby-model')}
          />
        )}
        {(modal === 'settings' || modal === 'standby-model') && (
          <Settings
            config={config}
            close={modal === 'standby-model' ? () => setModal('sharing') : close}
            localCLI={session.localCLI}
            saved={(value) => {
              setConfig(value);
              setMode(value.model ? 'ask' : 'search');
              notify(
                value.hasKey && !value.encrypted
                  ? 'Key available until you quit Meg.'
                  : value.model
                    ? 'Model selected · ' + value.model
                    : 'Working offline',
              );
            }}
          />
        )}
        {modal === 'projects' && (
          <Projects {...{ id, forget, close }} folders={session.folders} choose={chooseProject} />
        )}
        {modal === 'search' && <Finder {...{ snapshot, threads, close, openSource, changeThread, busy }} />}
        {modal === 'help' && <Guide {...{ close, setModal }} />}
        {confirmation && (
          <Modal label={confirmation.label} close={() => setConfirmation(null)}>
            <p>{confirmation.message}</p>
            <footer>
              <button className="plain" onClick={() => setConfirmation(null)}>
                Cancel
              </button>
              <button
                className="primary danger"
                onClick={() => {
                  setConfirmation(null);
                  confirmation.run();
                }}
              >
                {confirmation.action}
              </button>
            </footer>
          </Modal>
        )}
      </Presence>
      <Presence>
        {notice && (
          <div className="toast" role="status">
            {notice}
            <IconButton label="Dismiss" onClick={() => notify('')}>
              <X />
            </IconButton>
          </div>
        )}
      </Presence>
    </div>
  );
}

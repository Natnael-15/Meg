import React, { useState } from 'react';
import {
  Sun,
  Moon,
  PanelLeft,
  Plus,
  SquarePen,
  Search,
  Files,
  GitPullRequest,
  NotebookPen,
  Settings2,
  X,
  Minus,
  Square,
  Folder,
  FolderOpen,
  FolderPlus,
  MessageSquare,
  Trash2,
  ChevronDown,
  Check,
  GitBranch,
  ShieldCheck,
  CircleHelp,
  Cloud,
} from 'lucide-react';
import { Switch } from './CompanionSettings';
import { Character } from './Characters';
import { api, IconButton, Mark, mac, key, Modal } from './ui';

const tools = [
  { label: 'Files', icon: Files },
  { label: 'Changes', icon: GitPullRequest },
  { label: 'Notes', icon: NotebookPen },
];
export function Sidebar({
  snapshot,
  threads,
  active,
  config,
  newChat,
  collapse,
  changeThread,
  setModal,
  openPanel,
  panel,
  askDelete,
  busy,
}) {
  const [night, setNight] = useState(() => document.documentElement.dataset.theme === 'night');
  function toggle() {
    const next = night ? 'day' : 'night';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme', next);
    api.companionTheme?.(next);
    setNight(!night);
  }
  return (
    <aside className="sidebar">
      <header className="brand">
        <Mark />
        Meg
        <IconButton label="Hide sidebar" onClick={collapse}>
          <PanelLeft />
        </IconButton>
      </header>
      <nav>
        <button className="new-chat" onClick={newChat} disabled={busy}>
          <SquarePen />
          New chat<kbd aria-hidden="true">{key} N</kbd>
        </button>
        <button onClick={() => setModal('search')}>
          <Search />
          Search<kbd aria-hidden="true">{key} K</kbd>
        </button>
      </nav>
      <div className="eyebrow">Project</div>
      <nav>
        {tools.map(({ label, icon: Icon }) => (
          <button
            aria-label={label}
            key={label}
            onClick={() => openPanel(label)}
            className={panel?.view === label ? 'active' : ''}
          >
            <Icon />
            {label}
            {label === 'Files' && (
              <small>
                {snapshot.files.length}
                {snapshot.truncated ? '+' : ''}
              </small>
            )}
            {label === 'Changes' && !!snapshot.changes.length && <small>{snapshot.changes.length}</small>}
          </button>
        ))}
      </nav>
      <div className="eyebrow">Recent chats</div>
      <div className="history">
        {!threads.length && <p>Chats for this project will appear here.</p>}
        {threads.map((t) => (
          <div className={'thread ' + (t.id === active ? 'active' : '')} key={t.id}>
            <button title={t.title} onClick={() => changeThread(t.id)} disabled={busy}>
              <MessageSquare />
              <span>{t.title}</span>
            </button>
            <IconButton label={'Delete ' + t.title} onClick={() => askDelete(t)} disabled={busy}>
              <Trash2 />
            </IconButton>
          </div>
        ))}
      </div>
      <nav className="foot">
        <button onClick={() => setModal('help')}>
          <CircleHelp />
          Quick guide
        </button>
        <button onClick={() => setModal('settings')}>
          <Settings2 />
          Settings
        </button>
        <div className="privacy">
          {config.remote && config.model ? (
            <>
              <Cloud />
              Remote model
            </>
          ) : (
            <>
              <ShieldCheck />
              {config.model ? 'Local model' : 'Offline mode'}
            </>
          )}
          <IconButton label={night ? 'Use light theme' : 'Use dark theme'} onClick={toggle}>
            {night ? <Sun /> : <Moon />}
          </IconButton>
        </div>
      </nav>
    </aside>
  );
}
export function Titlebar({ hidden, expand, snapshot, sample, setModal, open, busy, standby, toggleStandby }) {
  return (
    <header className="titlebar">
      {hidden && (
        <IconButton label="Show sidebar" onClick={expand}>
          <PanelLeft />
        </IconButton>
      )}
      <button disabled={busy} className="project-selector" title={snapshot.root} onClick={() => setModal('projects')}>
        <Folder />
        <strong>{snapshot.name}</strong>
        <ChevronDown />
      </button>
      {sample ? (
        <span className="sample-badge">Sample project</span>
      ) : (
        snapshot.branch && (
          <span className="branch">
            <GitBranch />
            {snapshot.branch}
          </span>
        )
      )}
      <button disabled={busy} className="open-folder" onClick={open}>
        <FolderOpen />
        Open folder
      </button>
      <div className="standby-bar">
        <button title="Companion settings" aria-label="Companion settings" onClick={() => setModal('standby')}>
          <span className="standby-face">
            <Character kind={standby.kind || 'fox'} mood="idle" reduced />
          </span>
          <span className="standby-label">Standby</span>
          {standby.target && <i />}
        </button>
        <Switch label="Standby" value={!!standby.enabled} onChange={toggleStandby} />
      </div>
      {!mac && (
        <div className="window-tools">
          <IconButton label="Minimize" onClick={() => api.window('minimize')}>
            <Minus />
          </IconButton>
          <IconButton label="Maximize or restore" onClick={() => api.window('maximize')}>
            <Square />
          </IconButton>
          <IconButton label="Close Meg" onClick={() => api.window('close')}>
            <X />
          </IconButton>
        </div>
      )}
    </header>
  );
}
export function Finder({ snapshot, threads, close, openSource, changeThread, busy }) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const chats = threads
    .filter((t) => t.title.toLowerCase().includes(term) || t.messages.some((m) => m.text.toLowerCase().includes(term)))
    .slice(0, 8);
  const files = snapshot.files.filter((f) => f.path.toLowerCase().includes(term)).slice(0, 24);
  function first() {
    if (chats.length && !busy) {
      changeThread(chats[0].id);
      close();
    } else if (files.length) {
      openSource(files[0]);
      close();
    }
  }
  return (
    <Modal label="Search" close={close} className="finder">
      <div className="filter">
        <Search />
        <input
          autoFocus
          placeholder="Search chats and filenames"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') first();
          }}
        />
      </div>
      <div className="results">
        {!!chats.length && <div className="eyebrow">Chats</div>}
        {chats.map((t) => (
          <button
            disabled={busy}
            key={t.id}
            onClick={() => {
              changeThread(t.id);
              close();
            }}
          >
            <MessageSquare />
            {t.title}
          </button>
        ))}
        {!!files.length && <div className="eyebrow">Project files</div>}
        {files.map((f) => (
          <button
            key={f.path}
            onClick={() => {
              openSource(f);
              close();
            }}
          >
            <Files />
            {f.path}
          </button>
        ))}
        {!chats.length && !files.length && (
          <p>No matching chats or filenames. Use Search in the composer to find text inside files.</p>
        )}
      </div>
    </Modal>
  );
}
export function Projects({ folders, id, choose, close, forget }) {
  return (
    <Modal label="Switch project" close={close}>
      <div className="results">
        {folders.map((f) => (
          <div className="folder-row" key={f.id}>
            <button onClick={() => choose(f.id)}>
              {f.id === id ? <Check /> : <Folder />}
              <div>
                {f.name}
                <small>{f.sample ? 'Sample project' : f.root}</small>
              </div>
            </button>
            {f.id !== id && !f.sample && (
              <IconButton label={'Forget ' + f.name} onClick={() => forget(f)}>
                <Trash2 />
              </IconButton>
            )}
          </div>
        ))}
      </div>
      <footer>
        <button className="secondary" onClick={() => choose()}>
          <FolderPlus />
          Open another folder
        </button>
      </footer>
    </Modal>
  );
}
export function Guide({ close, setModal }) {
  return (
    <Modal label="Quick guide" close={close} className="guide">
      <p>
        <b>Try Daybreak.</b> It’s a working sample travel journal. Start with Project brief, then click a numbered
        source to see the exact line.
      </p>
      <p>
        <b>Try an edit.</b> Open <code>src/journal.js</code> in Files. Choose Edit to make a change yourself, or ask a
        connected model to “trim spaces around the search term”. Inspect the diff, apply it and run the tests. Reopen a
        diff under Changes to undo it before quitting.
      </p>
      <p>
        <b>Bring your own project.</b> Open a folder you trust. Notes and chats stay with each project on this computer.
        Use Write handoff to take a Markdown summary with you.
      </p>
      <p>
        <b>Control the context.</b> Pin up to four files with <Plus />. Ask uses relevant excerpts, recent turns and
        notes. Edit sends one complete file. Remote requests require confirmation.
      </p>
      <p>
        <b>Take Meg with you.</b> Turn on Standby, then close the workspace. Click Meg for chat or double-click to
        return. Click the Standby label to choose a window for local vision. Right-click the tray icon to quit.
      </p>
      <div className="shortcuts">
        <kbd aria-hidden="true">{key} N</kbd>New chat<kbd aria-hidden="true">{key} K</kbd>Search<kbd>{key} B</kbd>
        Sidebar<kbd>{key} O</kbd>Open folder
      </div>
      <footer>
        <button className="secondary" onClick={() => setModal('settings')}>
          Model settings
        </button>
        <button className="primary" onClick={close}>
          Got it
        </button>
      </footer>
    </Modal>
  );
}

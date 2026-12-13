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
  MessageSquare,
  GitBranch,
  ShieldCheck,
  CircleHelp,
  Cloud,
} from 'lucide-react';
import Library from './Library';
import { Switch } from './CompanionSettings';
import { Character } from './Characters';
import { api, IconButton, Mark, mac, key, Modal } from './ui';

const tools = [
  { label: 'Files', icon: Files },
  { label: 'Changes', icon: GitPullRequest },
  { label: 'Notes', icon: NotebookPen },
];
export function Sidebar({
  library,
  id,
  active,
  config,
  newChat,
  collapse,
  setModal,
  choose,
  forget,
  editThread,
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
      <Library groups={library} {...{ id, active, busy, choose, forget, editThread }} open={() => choose()} />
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
export function Titlebar({
  hidden,
  expand,
  snapshot,
  sample,
  setModal,
  standby,
  toggleStandby,
  thread,
  openPanel,
  panel,
}) {
  return (
    <header className="titlebar">
      {hidden && (
        <IconButton label="Show sidebar" onClick={expand}>
          <PanelLeft />
        </IconButton>
      )}
      <div className="workspace-title">
        <strong title={thread?.title || snapshot?.root}>{thread?.title || snapshot?.name || 'New chat'}</strong>
        {sample ? (
          <span className="sample-badge">Sample project</span>
        ) : (
          snapshot?.branch && (
            <span className="branch">
              <GitBranch />
              {snapshot.branch}
            </span>
          )
        )}
      </div>
      {snapshot && (
        <div className="project-tools">
          {tools.map(({ label, icon: Icon }) => (
            <button
              key={label}
              aria-label={label}
              title={label}
              aria-pressed={panel?.view === label}
              onClick={() => openPanel(label)}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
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
export function Finder({ snapshot, library, close, openSource, choose, busy }) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const chats = library
    .flatMap((group) =>
      group.threads
        .filter(
          (t) => t.title.toLowerCase().includes(term) || t.messages?.some((m) => m.text.toLowerCase().includes(term)),
        )
        .map((t) => ({ ...t, owner: group.id, section: group.label || group.name })),
    )
    .slice(0, 16);
  const folders = term ? library.filter((g) => g.id !== 'general' && g.name.toLowerCase().includes(term)) : [];
  const files = (snapshot?.files || []).filter((f) => f.path.toLowerCase().includes(term)).slice(0, 24);
  function first() {
    if (chats.length && !busy) choose(chats[0].owner, chats[0].id);
    else if (folders.length && !busy) choose(folders[0].id);
    else if (files.length) {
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
          placeholder="Search chats, folders and files"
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
          <button disabled={busy} key={t.owner + t.id} onClick={() => choose(t.owner, t.id)}>
            <MessageSquare />
            <span>{t.title}</span>
            <small>{t.section}</small>
          </button>
        ))}
        {!!folders.length && <div className="eyebrow">Folders</div>}
        {folders.map((f) => (
          <button key={f.id} disabled={busy} onClick={() => choose(f.id)}>
            <Folder />
            {f.label || f.name}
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
            <span>{f.path}</span>
          </button>
        ))}
        {!chats.length && !files.length && !folders.length && <p>No matching conversations, folders or files.</p>}
      </div>
    </Modal>
  );
}
export function RenameChat({ target, close, save }) {
  const [value, setValue] = useState(target.title);
  return (
    <Modal label="Rename chat" className="rename" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) save(value.trim());
        }}
      >
        <label>
          Chat title
          <input
            autoFocus
            onFocus={(e) => e.target.select()}
            value={value}
            maxLength={100}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <footer>
          <button type="button" className="plain" onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={!value.trim()} className="primary">
            Save name
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function Guide({ close, setModal }) {
  return (
    <Modal label="Quick guide" close={close} className="guide">
      <p>
        <b>Start a conversation.</b> New chat keeps your files out of the conversation. Use the pencil next to a folder
        to start a chat with project context. Click a chat’s menu to rename or delete it.
      </p>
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

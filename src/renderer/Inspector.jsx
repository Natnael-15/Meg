import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  X,
  Pin,
  PinOff,
  Pencil,
  FileCode2,
  Search,
  ChevronRight,
  GitCommitHorizontal,
  Undo2,
  Play,
  RefreshCw,
  Check,
  FileDiff,
} from 'lucide-react';
import { IconButton, CopyButton, api } from './ui';

function Files({ snapshot, openSource, pins, pin, scratch }) {
  const [filter, setFilter] = useState('');
  const matches = snapshot.files.filter((file) => file.path.toLowerCase().includes(filter.toLowerCase()));
  return (
    <>
      <div className="filter">
        <Search />
        <input
          autoFocus
          placeholder="Filter files"
          aria-label="Filter files"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <div className="pane-scroll">
        <div className="eyebrow">
          {matches.length} {matches.length === 1 ? 'file' : 'files'} {snapshot.truncated ? '· Partial index' : ''}
        </div>
        {matches.map(({ path }) => (
          <div className="file-row" key={path}>
            <button title={path} onClick={() => openSource({ path })}>
              <FileCode2 />
              {path}
              {scratch.drafts.has(path) && <small>Draft</small>}
            </button>
            <IconButton
              label={(pins.includes(path) ? 'Unpin ' : 'Pin ') + path}
              className={pins.includes(path) ? 'on' : ''}
              onClick={() => pin(path)}
            >
              {pins.includes(path) ? <PinOff /> : <Pin />}
            </IconButton>
          </div>
        ))}
        {!matches.length && (
          <p className="muted">No matching text files. Generated, ignored, sensitive and large files are skipped.</p>
        )}
      </div>
    </>
  );
}

function Tests({ snapshot, check, testing, test, explain, busy }) {
  if (!snapshot.scripts?.test && !check && !testing) return null;
  return (
    <div className="test-card">
      <div>
        <strong>
          {testing ? (
            'Testing…'
          ) : check ? (
            <span className={check.passed ? 'green' : 'red'}>
              {check.passed ? 'Passed' : 'Failed'} · {(check.duration / 1000).toFixed(1)}s
            </span>
          ) : (
            'npm test'
          )}
        </strong>
        {testing ? (
          <button className="secondary" onClick={() => api.stop()}>
            Stop
          </button>
        ) : (
          <button className="secondary" onClick={test} disabled={busy}>
            <Play />
            Run tests
          </button>
        )}
      </div>
      {check && !testing && (
        <details key={check.time} open={!check.passed}>
          <summary>Output · {check.time}</summary>
          <pre>{check.output || 'No output'}</pre>
          <CopyButton text={check.output} />
          {!check.passed && (
            <button className="link" onClick={explain}>
              Draft a question for Meg
            </button>
          )}
        </details>
      )}
    </div>
  );
}

function Changes({ snapshot, openSource, scratch, review, ...props }) {
  return (
    <div className="pane-scroll">
      <Tests snapshot={snapshot} {...props} />
      {scratch.reviews.length > 0 && (
        <div className="review-log">
          <div className="eyebrow">This session</div>
          {scratch.reviews.map((item) => (
            <button key={item.id} onClick={() => review(item)}>
              <FileDiff />
              <span>{item.path}</span>
              <small>{item.state || 'Review'}</small>
            </button>
          ))}
        </div>
      )}
      <div className="eyebrow">
        {snapshot.branch || 'No Git history'} · {snapshot.changes.length} changes
      </div>
      {!snapshot.changes.length && (
        <p className="muted">
          {snapshot.branch
            ? 'No visible changes in this project.'
            : 'Open a Git repository to inspect changes and recent commits.'}
        </p>
      )}
      {snapshot.changes.map((change) => (
        <details className="change" key={change.path}>
          <summary>
            <b>{change.status}</b>
            {change.path}
          </summary>
          {change.diff && (
            <pre>
              {change.diff.split('\n').map((line, i) => (
                <div className={line.startsWith('+') ? 'add' : line.startsWith('-') ? 'remove' : ''} key={i}>
                  {line}
                </div>
              ))}
            </pre>
          )}
          {change.status !== 'D' && (
            <button className="link" onClick={() => openSource(change)}>
              View file <ChevronRight />
            </button>
          )}
        </details>
      ))}
      {!!snapshot.commits.length && (
        <>
          <div className="eyebrow space">Recent commits</div>
          {snapshot.commits.map((c) => (
            <div className="commit" key={c.hash}>
              <GitCommitHorizontal />
              <div>
                {c.subject}
                <small>
                  {c.hash} · {new Date(c.date).toLocaleDateString()}
                </small>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
function Source({ id, source, pins, pin, edit, review, notify, canEdit, busy, scratch }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(() => scratch.drafts.get(source.path)?.text ?? null);
  function changeDraft(text) {
    if (text === null) scratch.drafts.delete(source.path);
    else scratch.drafts.set(source.path, { hash: scratch.drafts.get(source.path)?.hash ?? file.hash, text });
    setDraft(text);
  }
  const code = useRef(null);
  const { path, line } = source;
  useEffect(() => {
    let live = true;
    api
      .read(id, path)
      .then((f) => {
        if (live) setFile(f);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, path]);
  useEffect(() => {
    if (file && line) code.current?.querySelector('mark')?.scrollIntoView({ block: 'center' });
  }, [file, line]);
  if (error) return <p className="notice">{error}</p>;
  if (!file) return <p className="muted">Opening file…</p>;
  const pinned = pins.includes(path);
  const propose = async () => {
    try {
      const result = await api.propose(id, path, scratch.drafts.get(path).hash, draft);
      scratch.drafts.delete(path);
      review(result);
    } catch (e) {
      notify(e.message);
    }
  };
  return (
    <>
      <div className="file-title">{path}</div>
      {draft !== null ? (
        <>
          <textarea
            className="code editor"
            aria-label="File contents"
            autoFocus
            spellCheck={false}
            value={draft}
            onChange={(e) => changeDraft(e.target.value)}
          />
          <footer>
            <button className="plain" onClick={() => changeDraft(null)}>
              Discard draft
            </button>
            <button className="primary" onClick={propose} disabled={draft === file.text}>
              Review edit
            </button>
          </footer>
        </>
      ) : (
        <>
          <div className="file-tools">
            <button className={'plain ' + (pinned ? 'on' : '')} onClick={() => pin(path)}>
              {pinned ? <PinOff /> : <Pin />}
              {pinned ? 'Unpin' : 'Pin'}
            </button>
            <button className="plain" onClick={() => changeDraft(file.text)}>
              <Pencil />
              Edit
            </button>
            <CopyButton text={file.text} />
            {canEdit && (
              <button className="secondary" disabled={busy} onClick={() => edit(path)}>
                Ask Meg to edit
              </button>
            )}
          </div>
          <pre className="code" ref={code}>
            {file.text.split(/\r?\n/).map((value, i) => {
              const Row = i + 1 === line ? 'mark' : 'span';
              return (
                <Row key={i}>
                  <i>{i + 1}</i>
                  {value || ' '}
                </Row>
              );
            })}
          </pre>
        </>
      )}
    </>
  );
}
function Patch({ proposal, decide, ...props }) {
  const [pending, setPending] = useState(false);
  const first = useRef(null);
  useEffect(() => {
    first.current?.scrollIntoView({ block: 'center' });
  }, [proposal.id]);
  const start = proposal.hunks.findIndex((h) => h.type !== 'same');
  async function run(action) {
    setPending(true);
    try {
      await decide(action, proposal);
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <div className="file-title">
        <FileDiff />
        {proposal.path}
        <b className="green">+{proposal.added}</b>
        <b className="red">−{proposal.removed}</b>
      </div>
      <pre className="code patch">
        {proposal.hunks.map((h, i) => (
          <span ref={i === start ? first : null} key={i} className={h.type}>
            <i>{h.type === 'add' ? '+' : h.type === 'remove' ? '−' : ' '}</i>
            {h.text || ' '}
          </span>
        ))}
      </pre>
      {proposal.state === 'Applied' && <Tests {...props} />}
      <footer>
        {proposal.state ? (
          <>
            <strong>{proposal.state}</strong>
            {proposal.state === 'Applied' && (
              <button className="secondary" disabled={pending || props.testing} onClick={() => run('undo')}>
                <Undo2 />
                Undo
              </button>
            )}
          </>
        ) : (
          <>
            <button className="plain" disabled={pending} onClick={() => run('reject')}>
              Reject
            </button>
            <button className="primary" disabled={pending || props.testing} onClick={() => run('apply')}>
              <Check />
              Apply change
            </button>
          </>
        )}
      </footer>
    </>
  );
}
export function Inspector({ panel, setPanel, notes, saveNotes, refresh, ...props }) {
  const { view, source, proposal } = panel;
  const detail = view === 'Source' || view === 'Review';
  return (
    <aside className="inspector" aria-label={view}>
      <header>
        {detail && (
          <IconButton label="Back to files" onClick={() => setPanel({ view: 'Files' })}>
            <ArrowLeft />
          </IconButton>
        )}
        <h2>{view}</h2>
        {['Files', 'Changes'].includes(view) && (
          <IconButton label="Refresh project" onClick={refresh}>
            <RefreshCw />
          </IconButton>
        )}
        <IconButton label="Close panel" onClick={() => setPanel(null)}>
          <X />
        </IconButton>
      </header>
      {view === 'Files' && <Files {...props} />}
      {view === 'Changes' && <Changes {...props} />}
      {view === 'Notes' && (
        <div className="notes">
          <p>
            Keep decisions and next steps with this project. Meg includes the beginning of these notes in model context
            and handoffs.
          </p>
          <textarea
            autoFocus
            aria-label="Project notes"
            placeholder="What should Meg remember?"
            maxLength={20000}
            value={notes}
            onChange={(e) => saveNotes(e.target.value)}
          />
          <small>Saved locally · {notes.length.toLocaleString()} characters</small>
        </div>
      )}
      {view === 'Source' && <Source key={source.path} source={source} {...props} />}
      {view === 'Review' && <Patch proposal={proposal} {...props} />}
    </aside>
  );
}

import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronRight,
  Ellipsis,
  Folder,
  FolderOpen,
  FolderPlus,
  MessageSquare,
  Pencil,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { IconButton } from './ui';
import './library.css';

function age(when) {
  if (!when) return '';
  const minutes = Math.floor((Date.now() - new Date(when).getTime()) / 60000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return 'now';
  if (minutes < 60) return minutes + 'm';
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h';
  if (minutes < 10080) return Math.floor(minutes / 1440) + 'd';
  return new Date(when).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function Options({ title, rename, remove, folder = false, disabled }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(),
    menu = useRef();
  useLayoutEffect(() => {
    if (!open) return;
    const el = menu.current;
    const box = ref.current.getBoundingClientRect();
    el.style.left = Math.max(8, box.right - el.offsetWidth) + 'px';
    el.style.top =
      (box.bottom + el.offsetHeight + 8 < window.innerHeight ? box.bottom + 3 : box.top - el.offsetHeight - 3) + 'px';
    el.querySelector('button').focus({ preventScroll: true });
    const outside = (e) => {
      if (!el.contains(e.target) && !ref.current.contains(e.target)) setOpen(false);
    };
    const key = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        ref.current.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const buttons = [...el.querySelectorAll('button')];
        buttons[
          (buttons.indexOf(document.activeElement) + buttons.length + (e.key === 'ArrowDown' ? 1 : -1)) % buttons.length
        ].focus();
      }
    };
    const hide = () => setOpen(false);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', key, true);
    document.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open]);
  function run(action) {
    setOpen(false);
    ref.current.focus();
    action();
  }
  const label = (folder ? 'Folder options for ' : 'Options for ') + title;
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-expanded={open}
        title={label}
        disabled={disabled}
        className="icon-btn row-options"
        onClick={() => setOpen(!open)}
      >
        <Ellipsis />
      </button>
      {open &&
        createPortal(
          <div className="library-menu" ref={menu} role="group" aria-label={label}>
            {rename && (
              <button onClick={() => run(rename)}>
                <Pencil />
                Rename chat
              </button>
            )}
            <button className="remove-entry" onClick={() => run(remove)}>
              <Trash2 />
              {folder ? 'Forget project' : 'Delete chat'}
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

function Group({ group, id, active, busy, choose, forget, editThread }) {
  const { name, threads, root } = group;
  const owner = group.id,
    general = owner === 'general',
    selected = owner === id;
  const key = 'fold:' + owner;
  const [fold, setFold] = useState(() => !general && localStorage.getItem(key) === 'true');
  function collapse(next) {
    setFold(next);
    localStorage.setItem(key, String(next));
  }
  useLayoutEffect(() => {
    if (selected && !general) {
      setFold(false);
      localStorage.removeItem(key);
    }
  }, [selected, general, active, key]);
  function go(threadId) {
    if (fold) collapse(false);
    choose(owner, threadId);
  }
  const nameLabel = group.label || name;
  return (
    <div className={'library-group' + (general ? ' loose' : '')} data-owner={owner}>
      {general ? (
        <div className="library-heading">Conversations</div>
      ) : (
        <div className={'folder-head' + (selected ? ' current' : '')}>
          <button
            className="fold-btn"
            aria-expanded={!fold}
            aria-label={(fold ? 'Expand ' : 'Collapse ') + name}
            onClick={() => collapse(!fold)}
          >
            <ChevronRight />
          </button>
          <button className="folder-name" title={root} aria-label={name} disabled={busy} onClick={() => go()}>
            {selected ? <FolderOpen /> : <Folder />}
            <span>{nameLabel}</span>
          </button>
          {!group.sample && <Options folder title={name} remove={() => forget(group)} disabled={busy} />}
          <IconButton label={'New chat in ' + name} className="new-in" disabled={busy} onClick={() => go('')}>
            <SquarePen />
          </IconButton>
        </div>
      )}
      <div className="library-children" inert={fold || undefined} aria-hidden={fold}>
        <div>
          {!threads.length &&
            (general ? (
              <p>Chats without a folder appear here.</p>
            ) : (
              <button className="first-thread" onClick={() => go('')} disabled={busy}>
                Start a chat
              </button>
            ))}
          {threads.map((t) => {
            const current = selected && active === t.id;
            return (
              <div className={'thread' + (current ? ' active' : '')} key={t.id}>
                <button
                  title={t.title}
                  aria-label={t.title}
                  aria-current={current ? 'page' : undefined}
                  disabled={busy}
                  onClick={() => go(t.id)}
                >
                  {general && <MessageSquare />}
                  <span>{t.title}</span>
                </button>
                <time>{age(t.updatedAt)}</time>
                <Options
                  title={t.title}
                  disabled={busy}
                  rename={() => editThread(owner, t, true)}
                  remove={() => editThread(owner, t, false)}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function Library({ groups, open, ...props }) {
  const scroller = useRef();
  useLayoutEffect(() => {
    const list = scroller.current;
    const selected = list.querySelector('.thread.active') || list.querySelector('.folder-head.current');
    if (selected) selected.scrollIntoView({ block: 'nearest' });
  }, [props.id, props.active]);
  return (
    <div className="library" ref={scroller}>
      <div className="library-heading">
        Folders
        <IconButton label="Open folder" disabled={props.busy} onClick={open}>
          <FolderPlus />
        </IconButton>
      </div>
      {groups.map((group) => (
        <Group key={group.id} {...props} group={group} />
      ))}
    </div>
  );
}

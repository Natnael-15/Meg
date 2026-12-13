import { Presence } from './motion';
import React, { useRef, useState, useEffect } from 'react';
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  FileDiff,
  FileText,
  FolderSearch,
  MessageSquare,
  Paperclip,
  PencilLine,
  Plus,
  Search,
  Settings2,
  Square,
  X,
  Zap,
} from 'lucide-react';
import { IconButton, commands, modelName } from './ui';
const modes = [
  { name: 'ask', label: 'Ask', icon: MessageSquare },
  { name: 'search', label: 'Search', icon: Search },
  { name: 'edit', label: 'Edit', icon: PencilLine },
];
const icons = [BookOpen, FileDiff, FileText];
export default function Composer({
  general,
  home,
  input,
  mode,
  choose,
  text,
  setText,
  pins,
  pin,
  busy,
  send,
  stop,
  config,
  settings,
  files,
}) {
  const [menu, setMenu] = useState('');
  const container = useRef();
  useEffect(() => {
    if (!menu) return;
    const hide = (e) => {
      if (!container.current.contains(e.target)) setMenu('');
    };
    const escape = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenu('');
      }
    };
    window.addEventListener('pointerdown', hide);
    window.addEventListener('keydown', escape, true);
    return () => {
      window.removeEventListener('pointerdown', hide);
      window.removeEventListener('keydown', escape, true);
    };
  }, [menu]);
  const current = modes.find((m) => m.name === mode);
  const placeholder = general
    ? 'Ask Meg anything…'
    : mode === 'edit'
      ? pins.length === 1
        ? 'Describe the change you want…'
        : 'Pin one file to suggest an edit…'
      : mode === 'ask'
        ? 'Ask Meg anything about this project…'
        : 'Search the project or ask where to start…';
  function submit() {
    if (!busy && text.trim()) send(text, mode, pins);
  }
  const toggle = (name) => setMenu((m) => (m === name ? '' : name));
  function run(action) {
    setMenu('');
    send(action.prompt, action.id, pins);
  }
  return (
    <div className="composer-wrap" ref={container}>
      <div className="composer">
        {!!pins.length && (
          <div className="pins">
            {pins.map((path) => (
              <button key={path} aria-label={'Remove pin ' + path} title={'Unpin ' + path} onClick={() => pin(path)}>
                <Paperclip />
                <span>{path}</span>
                <X />
              </button>
            ))}
          </div>
        )}
        <textarea
          ref={input}
          aria-label="Message Meg"
          rows={1}
          value={text}
          maxLength={12000}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="toolbar">
          {general ? (
            <span className="general-context">
              <MessageSquare />
              No folder
            </span>
          ) : (
            <>
              <IconButton label="Pin files" onClick={files}>
                <Plus />
              </IconButton>
              <button className="mode-btn" onClick={() => toggle('mode')} aria-expanded={menu === 'mode'}>
                <current.icon />
                {current.label}
                <ChevronDown />
              </button>
              {!home && (
                <IconButton label="Project actions" onClick={() => toggle('actions')}>
                  <Zap />
                </IconButton>
              )}
            </>
          )}
          <button
            className="model-btn"
            aria-label="Choose model"
            onClick={settings}
            title={config.model || 'Connect a model'}
          >
            <span className={'dot ' + (config.model ? (config.remote ? 'cloud' : 'live') : '')} />
            <span>{config.model ? modelName(config) : 'Connect model'}</span>
            <ChevronDown />
          </button>
          {busy ? (
            <IconButton label="Stop response" className="send" onClick={stop}>
              <Square fill="currentColor" />
            </IconButton>
          ) : (
            <IconButton label="Send message" className="send" onClick={submit} disabled={!text.trim()}>
              <ArrowUp />
            </IconButton>
          )}
          <Presence>
            {menu && (
              <div className="popover mode-menu">
                {menu === 'mode' ? (
                  <>
                    {modes.map((m) => (
                      <button
                        key={m.name}
                        onClick={() => {
                          setMenu('');
                          choose(m.name);
                        }}
                      >
                        <m.icon />
                        {m.label}
                        {m.name === mode ? <Check /> : m.name !== 'search' && !config.model ? <Settings2 /> : null}
                      </button>
                    ))}
                    <hr />
                    <button
                      onClick={() => {
                        setMenu('');
                        files();
                      }}
                    >
                      <FolderSearch />
                      Browse files
                    </button>
                  </>
                ) : (
                  commands.map((action, i) => {
                    const Icon = icons[i];
                    return (
                      <button key={action.id} onClick={() => run(action)}>
                        <Icon />
                        {action.label}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </Presence>
        </div>
      </div>
      {home && !general && (
        <div className="suggestions">
          {commands.map((action, i) => {
            const Icon = icons[i];
            return (
              <button key={action.id} onClick={() => run(action)}>
                <Icon />
                {action.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

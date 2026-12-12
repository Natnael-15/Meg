import React, { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Download, RotateCcw, FileDiff, ArrowUpRight } from 'lucide-react';
import { IconButton, CopyButton, Mark, markdown, shortPath } from './ui';

// Convert numbered citations in prose only. Fenced and inline code stay literal.
function citations() {
  function walk(node) {
    if (!node.children || node.type === 'link') return;
    node.children = node.children.flatMap((child) => {
      if (child.type !== 'text') {
        walk(child);
        return [child];
      }
      return child.value
        .split(/(\[\d+\])/g)
        .filter(Boolean)
        .map((value) =>
          /^\[\d+\]$/.test(value)
            ? { type: 'link', url: '#source-' + value.slice(1, -1), children: [{ type: 'text', value }] }
            : { type: 'text', value },
        );
    });
  }
  return walk;
}
function Progress({ label }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="working" role="status">
      {label}
      <i />
      <i />
      <i />
      {seconds > 1 && <small> {seconds}s</small>}
    </div>
  );
}
function Answer({ message, openSource, exportText, review, retry, busy }) {
  const { text, sources = [], proposal, error, streaming } = message;
  return (
    <article className="answer">
      <div className="speaker">
        <Mark />
        Meg <span>{message.engine}</span>
      </div>
      {error ? (
        <div className="notice">{text}</div>
      ) : (
        <div className="prose">
          {text ? (
            <Markdown
              remarkPlugins={[remarkGfm, citations]}
              components={{
                img: () => null,
                a: ({ href, children }) => {
                  const index = /^#source-(\d+)$/.exec(href)?.[1];
                  const src = sources[index - 1];
                  return src ? (
                    <button
                      className="citation"
                      title={src.path + ':' + src.line}
                      aria-label={'Source ' + index + ' ' + src.path}
                      onClick={() => openSource(src)}
                    >
                      {index}
                    </button>
                  ) : (
                    <span>{children}</span>
                  );
                },
              }}
            >
              {text}
            </Markdown>
          ) : (
            <Progress label={message.status} />
          )}
        </div>
      )}
      {proposal && (
        <button className="patch-link" onClick={() => review(proposal)}>
          <FileDiff />
          <strong>{proposal.path}</strong>
          <span className="green">+{proposal.added}</span>
          <span className="red">−{proposal.removed}</span>
          <span>{proposal.state || 'Review'}</span>
          <ArrowUpRight />
        </button>
      )}
      {!!sources.length && (
        <details className="sources">
          <summary>
            {sources.length} source{sources.length === 1 ? '' : 's'}
          </summary>
          {sources.map((s, i) => (
            <button key={i} title={s.path} onClick={() => openSource(s)}>
              <span>{i + 1}</span>
              {shortPath(s.path)}:{s.line}
            </button>
          ))}
        </details>
      )}
      {!streaming && (
        <div className="message-tools">
          {!error && (
            <>
              <CopyButton text={markdown(message)} />
              <IconButton label="Save Markdown" onClick={() => exportText(markdown(message))}>
                <Download />
              </IconButton>
            </>
          )}
          {retry && (
            <IconButton label="Retry" disabled={busy} onClick={retry}>
              <RotateCcw />
            </IconButton>
          )}
        </div>
      )}
    </article>
  );
}
export function Conversation({ messages, ...props }) {
  const scroller = useRef();
  const bottom = useRef(true);
  const last = messages.at(-1);
  const wasStreaming = useRef(false);
  useEffect(() => {
    const el = scroller.current;
    if (
      !last?.streaming &&
      (!wasStreaming.current ||
        !last?.engine ||
        ['Project brief', 'Project search', 'Review changes', 'Write handoff'].includes(last.engine))
    ) {
      const turns = el.querySelectorAll('.user-message');
      const start = turns[turns.length - 1];
      if (start)
        el.scrollTop = Math.max(
          0,
          start.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 24,
        );
    } else if (bottom.current || (last?.streaming && !last.text)) el.scrollTop = el.scrollHeight;
    wasStreaming.current = !!last?.streaming;
  }, [last]);
  return (
    <div
      className="conversation"
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget;
        bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
      }}
    >
      <div className="reading">
        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div className="user-message" key={i}>
              {m.text}
              {m.pins?.length > 0 && <small>{m.pins.join(' · ')}</small>}
            </div>
          ) : (
            <Answer
              key={i}
              message={m}
              {...props}
              retry={i === messages.length - 1 && !m.streaming ? () => props.retry(messages[i - 1]) : null}
            />
          ),
        )}
      </div>
    </div>
  );
}

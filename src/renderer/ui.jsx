import React, { useEffect, useRef, useState } from 'react';
import { Check, X, Copy } from 'lucide-react';
import mark from './assets/mark.svg';
export const api = window.meg;
export const mac = api?.platform === 'darwin';
export const key = mac ? '⌘' : 'Ctrl';
export function Mark() {
  return <img className="mark" src={mark} alt="" draggable="false" />;
}
export function IconButton({ label, children, className = '', ...props }) {
  return (
    <button type="button" className={'icon-btn ' + className} aria-label={label} title={label} {...props}>
      {children}
    </button>
  );
}
export function Modal({ label, close, children, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={className}
      aria-label={label}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <header>
          <h2>{label}</h2>
          <IconButton label="Close dialog" onClick={close}>
            <X />
          </IconButton>
        </header>
        {children}
      </section>
    </dialog>
  );
}
export function CopyButton({ text }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={done ? 'Copied' : 'Copy'}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? <Check /> : <Copy />}
    </IconButton>
  );
}
export const commands = [
  { id: 'brief', label: 'Project brief', prompt: 'Give me a tour of this project.' },
  { id: 'changes', label: 'Review changes', prompt: 'Review what changed and what needs attention.' },
  { id: 'handoff', label: 'Write handoff', prompt: 'Write a handoff for my next session.' },
];
export const modelName = (config) => config.model?.split('/').at(-1) || 'Project search';
export function shortPath(file) {
  return file.split('/').at(-1);
}
export function markdown(message) {
  const sources = message.sources || [];
  const refs = sources.map(({ path, line }, i) => '[' + (i + 1) + '] ' + path + ':' + line);
  return message.text + (refs.length ? '\n\n## Sources\n\n' + refs.join('  \n') : '') + '\n';
}

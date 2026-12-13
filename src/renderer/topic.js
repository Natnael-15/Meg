// Choose a topic locally. A folder-free conversation never needs a second
// model request just to name a row in the sidebar.
const greeting = /^(?:hello|hi|hey)(?: meg)?$/i;
const request = /^(?:please |(?:could|can|would) you |(?:i[’']d like|i want|i need) (?:you )?to |help me (?:to )?)+/i;
const lead =
  /^(?:(?:tell me|teach me) about |let[’']s (?:talk about |discuss )|(?:plan|write|draft|create|make|suggest) (?:me )?(?:an? |the )|how (?:can|do) i )/i;

export function topic(text) {
  const first = text
    .replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b(?:api[_-]?key|password|token|secret)\s*[:=]\s*\S+/gi, ' ')
    .replace(/[*#\x60]+/g, '')
    .trim()
    .replace(/^(?:hey|hi|hello)(?: meg)?[\s,!:.–—-]+/i, '')
    .split(/[\n\r]|[.!?]\s/)[0]
    .replace(/\s+/g, ' ')
    .replace(/[.!?,:; ]+$/, '')
    .trim();
  const clean = first.replace(request, '').replace(lead, '').trim() || first;
  if (!clean || greeting.test(clean)) return 'Conversation';
  const short =
    clean.length > 54
      ? clean
          .slice(0, 53)
          .replace(/\s+\S*$/, '')
          .trimEnd()
          .toWellFormed() + '…'
      : clean;
  return short.charAt(0).toUpperCase() + short.slice(1);
}

export function nextTitle(thread, query, command) {
  if (
    thread &&
    (thread.renamed || (!greeting.test(thread.title) && !/^(?:conversation|new chat)$/i.test(thread.title)))
  )
    return thread.title;
  return command?.label || topic(query);
}

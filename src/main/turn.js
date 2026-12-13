const { offline, context } = require('./brief');
const { respond } = require('./assistant');

function remote(endpoint) {
  return !['localhost', '127.0.0.1', '[::1]'].includes(new URL(endpoint).hostname);
}

async function runTurn({ project, config, input, signal, onToken, confirm }) {
  const { mode, query, notes = '', pins = [], history = [] } = input;
  if (
    !['brief', 'changes', 'handoff', 'search', 'ask', 'edit'].includes(mode) ||
    !query.trim() ||
    query.length > 12000
  ) {
    throw new Error('Enter a request of up to 12,000 characters.');
  }
  if (!Array.isArray(pins) || pins.length > 4) throw new Error('Pin up to four files.');
  const general = project === null;
  if (general && (mode !== 'ask' || pins.length))
    throw new Error('Open a folder to use project tools or pinned files.');
  const snapshot = general ? null : await project.snapshot();
  signal.throwIfAborted();
  const params = { project, snapshot, mode, query, pins, notes };
  if (!['ask', 'edit'].includes(mode)) {
    const result = await offline(params);
    signal.throwIfAborted();
    return { ...result, snapshot };
  }
  if (!config?.model) throw new Error('Connect a model in settings to use this mode.');
  let file, grounding;
  if (general) {
    grounding = { sources: [] };
  } else if (mode === 'edit') {
    if (pins.length !== 1) throw new Error('Pin exactly one file to edit.');
    file = await project.read(pins[0]);
    if (file.text.length > 16000)
      throw new Error('Model edits support files up to 16,000 characters. Open this file to edit it directly.');
    grounding = { sources: [{ path: file.path, text: file.text, line: 1 }], summary: notes.slice(0, 800) };
  } else {
    grounding = await context(params);
  }
  signal.throwIfAborted();
  const messages = history.slice(-6).map(({ role, content }) => ({ role, content: content.slice(0, 1600) }));
  messages.push({ role: 'user', content: query });
  if (remote(config.endpoint) && !(await confirm({ endpoint: config.endpoint, ...grounding, messages }))) {
    throw new DOMException('Sending cancelled.', 'AbortError');
  }
  signal.throwIfAborted();
  const result = await respond({
    config,
    messages,
    ...grounding,
    mode: general ? 'conversation' : mode,
    signal,
    onToken,
  });
  signal.throwIfAborted();
  if (general) return { text: result.text, sources: [], snapshot: null };
  const proposal = file ? await project.propose(file.path, file.hash, result.replacement) : null;
  return { text: result.text, sources: grounding.sources, proposal, snapshot };
}
module.exports = { runTurn, remote };

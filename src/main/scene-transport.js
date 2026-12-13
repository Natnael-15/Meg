const { normalizeEndpoint } = require('./assistant-transport');
const { lookupTitle, isPublicTitle, validReferenceLink } = require('./references');

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_REPLY = 64 * 1024;

function localModel(config) {
  const model = config?.model?.trim();
  if (!model || /(?:^|[-:])cloud(?:$|:)/i.test(model)) {
    throw new Error('Choose a local vision model for this window.');
  }
  const url = new URL(normalizeEndpoint(config.endpoint));
  if (url.protocol !== 'http:' || !LOOPBACK.has(url.hostname)) {
    throw new Error('Window commentary requires a local HTTP model server.');
  }
  // Pin localhost to a literal address. Never rely on DNS to keep a frame local.
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  const base = url.pathname.slice(0, -3);
  const ollama = url.port === '11434' || /\/api(?:\/chat)?$/.test(base);
  url.pathname = ollama ? base.replace(/\/api(?:\/chat)?$/, '') + '/api/chat' : url.pathname + '/chat/completions';
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (config.apiKey?.trim()) headers.Authorization = 'Bearer ' + config.apiKey.trim();
  return { url: url.href, model, ollama, headers };
}

async function json(url, options, timeout, signal) {
  const deadline = AbortSignal.timeout(timeout);
  const active = signal ? AbortSignal.any([signal, deadline]) : deadline;
  try {
    active.throwIfAborted();
    const response = await fetch(url, {
      ...options,
      redirect: 'manual',
      signal: active,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    if (!response.ok || response.redirected || !response.body) {
      await response.body?.cancel();
      if (response.redirected || (response.status >= 300 && response.status < 400)) {
        throw new Error('Window commentary blocked a server redirect.');
      }
      if (options.method === 'GET') return null;
      if ([401, 403].includes(response.status)) throw new Error('Check the local server API key.');
      throw new Error('The server rejected this request. Load a model that accepts images.');
    }
    let size = 0;
    const chunks = [];
    for await (const part of response.body) {
      active.throwIfAborted();
      size += part.byteLength;
      if (size > MAX_REPLY) throw new Error('The server response was too large.');
      chunks.push(part);
    }
    active.throwIfAborted();
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Window commentary cancelled.', 'AbortError');
    if (options.method === 'GET' && (deadline.aborted || error instanceof SyntaxError || error instanceof TypeError)) {
      return null;
    }
    if (deadline.aborted) throw new Error('The local model took too long. Try a smaller vision model.');
    if (error instanceof SyntaxError) throw new Error('The local model returned an unreadable response.');
    if (error instanceof TypeError) throw new Error('Cannot reach the local vision model. Check the server.');
    throw error;
  }
}

async function generate({ url, model, ollama, headers }, system, data, jpeg, signal) {
  const content = JSON.stringify(data);
  const user = { role: 'user', content };
  if (jpeg) {
    const image = jpeg.toString('base64');
    if (ollama) user.images = [image];
    else
      user.content = [
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + image } },
        { type: 'text', text: content },
      ];
  }
  const payload = { model, stream: false, messages: [{ role: 'system', content: system }, user] };
  const temperature = data.question ? 0.25 : 0.55;
  if (ollama) {
    Object.assign(payload, { think: false, format: 'json', options: { num_predict: 256, temperature } });
  } else {
    Object.assign(payload, { max_tokens: 512, temperature });
    if (/qwen/i.test(model)) {
      // LM Studio's Qwen 3.5 runtime honors reasoning_effort. Template-only
      // controls can otherwise leave the whole token budget in reasoning.
      payload.reasoning_effort = 'none';
      payload.chat_template_kwargs = { enable_thinking: false };
    }
  }
  const response = await json(url, { method: 'POST', headers, body: JSON.stringify(payload) }, 45000, signal);
  const choice = response?.choices?.[0];
  const value = ollama ? response?.message?.content : choice?.message?.content;
  if (response?.done_reason === 'length' || (choice?.finish_reason && choice.finish_reason !== 'stop')) {
    throw new Error('Meg received an incomplete response. Disable model thinking or try a smaller vision model.');
  }
  if (response?.error || typeof value !== 'string' || !value.trim()) {
    throw new Error('No image response. Load a vision model on your local server.');
  }
  return value;
}

// A single deadline bounds search, optional game details and fallback together.
// Only the approved title and catalog IDs leave Meg, never a frame or chat.
async function reference(topic, signal, kind = 'general') {
  const limit = AbortSignal.timeout(6500);
  const active = signal ? AbortSignal.any([signal, limit]) : limit;
  return lookupTitle(topic, kind, (endpoint, params) => {
    const url = new URL(endpoint);
    url.search = new URLSearchParams(params);
    return json(
      url.href,
      {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'Meg/3.2 (https://github.com/Natnael-15/Meg)' },
      },
      4000,
      active,
    );
  });
}

module.exports = { localModel, generate, reference, isPublicTitle, validReferenceLink };

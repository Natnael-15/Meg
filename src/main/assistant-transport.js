'use strict';

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);
const MAX_BYTES = 4 * 1024 * 1024;

function normalizeEndpoint(endpoint) {
  const input = typeof endpoint === 'string' ? endpoint.trim() : '';
  if (!/^https?:\/\/[^/]/i.test(input) || /[?#\\\s]/.test(input) || !URL.canParse(input)) {
    throw new Error('Enter an HTTP or HTTPS server URL without a query or fragment.');
  }
  const url = new URL(input);
  if (url.username || url.password) throw new Error('Use the API key field for credentials.');
  if (!LOCAL.has(url.hostname) && url.protocol !== 'https:') {
    throw new Error('Remote servers must use HTTPS. Plain HTTP is only available on this computer.');
  }
  const base = url.href.replace(/\/+$/, '');
  return base.endsWith('/v1') ? base : `${base}/v1`;
}

// Provider errors may echo credentials, paths or prompt content. Only show known diagnostics.
function diagnostic(payload) {
  const problem = payload?.error ?? payload;
  return typeof problem === 'string' ? problem : problem?.message || '';
}

function serviceError(status, payload) {
  if (status === 401 || status === 403) return new Error('Access denied. Check the API key for this server.');
  if (status === 404) return new Error('Model or route not found. Check the server address and model name.');
  if (status === 429) return new Error('Model rate or usage limit reached. Try again later.');
  if (status >= 300 && status < 400) return new Error('Server redirect blocked. Use the final server URL.');
  const message = diagnostic(payload);
  if (/context (length|window)|too many tokens|context_length_exceeded/i.test(message)) {
    return new Error('This exceeds the model’s context window. Try fewer files or a new conversation.');
  }
  if (/no model|model.*(?:not found|not loaded)/i.test(message)) {
    return new Error('Load a model on the server and refresh the model list.');
  }
  return new Error(`The model server rejected the request${status ? ` (HTTP ${status})` : ''}.`);
}

function parseJSON(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Invalid response. Check that the server supports the OpenAI chat completions API.');
  }
}

async function* readText(response, limit = MAX_BYTES) {
  if (!response.body) throw new Error('The server sent an empty response.');
  const decoder = new TextDecoder();
  let size = 0;
  for await (const bytes of response.body) {
    size += bytes.byteLength;
    if (size > limit) throw new Error('The model response exceeded the size limit.');
    yield decoder.decode(bytes, { stream: true });
  }
  yield decoder.decode();
}

async function readJSON(response, limit) {
  let text = '';
  for await (const part of readText(response, limit)) text += part;
  return parseJSON(text);
}

// An SSE event can span multiple data lines. Network chunks can split a UTF-8
// character or the CRLF between lines. The final event may lack a blank line.
async function* events(response) {
  let buffer = '';
  let data = [];
  for await (const part of readText(response)) {
    buffer += part;
    const end = buffer.endsWith('\r') ? buffer.length - 1 : buffer.length;
    const lines = buffer.slice(0, end).split(/\r\n|\r|\n/);
    buffer = lines.pop() + buffer.slice(end);
    for (const line of lines) {
      if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
      else if (line === '' && data.length) {
        yield data.join('\n');
        data = [];
      }
    }
  }
  if (buffer.startsWith('data:')) data.push(buffer.slice(5).trim());
  if (data.length) yield data.join('\n');
}

async function* packets(response) {
  if (!response.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) {
    yield await readJSON(response);
    return;
  }
  let finished = false;
  for await (const event of events(response)) {
    if (!event.trim()) continue;
    if (event.trim() === '[DONE]') return;
    const packet = parseJSON(event);
    if (packet?.choices?.[0]?.finish_reason) finished = true;
    yield packet;
  }
  if (!finished) throw new Error('The model stream ended early. Try again.');
}

async function request(config, signal, payload, read) {
  const base = normalizeEndpoint(config.endpoint);
  const key = config.apiKey?.trim();
  if (!LOCAL.has(new URL(base).hostname) && !key) throw new Error('Add an API key for the remote server.');
  const headers = { Accept: 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;
  if (payload) headers['Content-Type'] = 'application/json';
  const timeout = AbortSignal.timeout(payload ? 300000 : 12000);
  const active = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const path = payload ? 'chat/completions' : 'models';
  async function send(body) {
    headers.Accept = body?.stream ? 'text/event-stream, application/json' : 'application/json';
    const result = await fetch(`${base}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: active,
      redirect: 'manual',
    });
    if (result.ok) {
      const value = await read(result);
      active.throwIfAborted();
      return value;
    }
    if (result.status >= 300 && result.status < 400) {
      await result.body?.cancel();
      throw serviceError(result.status);
    }
    const error = await readJSON(result, 8192).catch(() => null);
    // Retry exactly once, only when the provider explicitly rejects streaming.
    if (
      body?.stream &&
      [400, 422].includes(result.status) &&
      /stream.*(?:not supported|unsupported|must be false|disabled)|(?:unsupported|does not support).*stream/i.test(
        diagnostic(error),
      )
    ) {
      return send({ ...payload, stream: false });
    }
    throw serviceError(result.status, error);
  }
  try {
    active.throwIfAborted();
    return await send(payload);
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Request cancelled.', 'AbortError');
    if (timeout.aborted) throw new Error('The model server timed out. Check its status and try again.');
    if (error instanceof TypeError) throw new Error('Cannot reach the model server. Check its address and status.');
    throw error;
  }
}

async function listModels(config, signal) {
  return request(config, signal, null, async (response) => {
    const result = await readJSON(response);
    if (result?.error) throw serviceError(null, result);
    if (!Array.isArray(result?.data)) throw new Error('Expected a model list. Check the server URL.');
    const ids = result.data.map((entry) => entry?.id).filter((id) => typeof id === 'string' && id.trim());
    return [...new Set(ids)];
  });
}

module.exports = { listModels, normalizeEndpoint, request, packets, serviceError };

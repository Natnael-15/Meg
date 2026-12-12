// @vitest-environment node
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { listModels, normalizeEndpoint, respond } = createRequire(import.meta.url)('../../main/assistant.js');

const messages = [{ role: 'user', content: 'How does this work?' }];
const sources = [{ path: 'lib/hello.js', line: 1, text: 'say("hello");\r\n' }];
const json = (content, reason = 'stop') =>
  JSON.stringify({ choices: [{ message: { content }, finish_reason: reason }] });
const token = (content) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\r\n\r\n`;

let server;
async function stub(handle) {
  server = createServer(handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { endpoint: `http://127.0.0.1:${server.address().port}`, model: 'test' };
}

afterEach(async () => {
  if (!server) return;
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  server = undefined;
});

describe('OpenAI-compatible model servers', () => {
  it('normalizes local and encrypted remote base addresses without duplicating v1', () => {
    expect(normalizeEndpoint('http://localhost:11434')).toBe('http://localhost:11434/v1');
    expect(normalizeEndpoint('http://[::1]:1234/v1/')).toBe('http://[::1]:1234/v1');
    expect(normalizeEndpoint('https://example.test/api/v1/')).toBe('https://example.test/api/v1');
    for (const url of [
      'http://localhost.example.test',
      'http://127.0.0.1@outside.test',
      'https://user:secret@example.test',
      'https://example.test?token=abc',
      'file:///tmp/test',
    ]) {
      expect(() => normalizeEndpoint(url)).toThrow();
    }
  });

  it('requires a key before using a remote model', async () => {
    await expect(listModels({ endpoint: 'https://example.test' })).rejects.toThrow(/API key/);
  });

  it('discovers unique model IDs and sends keys only in the authorization header', async () => {
    let request;
    const config = await stub((req, res) => {
      request = [req.method, req.url, req.headers.authorization];
      res.end(JSON.stringify({ data: [{ id: 'qwen' }, {}, { id: 'qwen' }, { id: 'mistral' }] }));
    });
    const result = await listModels({ ...config, endpoint: `${config.endpoint}/v1/`, apiKey: 'local-key' });
    expect(result).toEqual(['qwen', 'mistral']);
    expect(request).toEqual(['GET', '/v1/models', 'Bearer local-key']);
  });

  it('does not follow redirects', async () => {
    const paths = [];
    const config = await stub((req, res) => {
      paths.push(req.url);
      res.writeHead(307, { Location: '/wrong' }).end();
    });
    await expect(listModels(config)).rejects.toThrow(/redirect/);
    expect(paths).toEqual(['/v1/models']);
  });

  it('keeps sensitive provider errors out of the UI', async () => {
    const config = await stub((req, res) => res.writeHead(401).end('Private text and credentials'.repeat(1000)));
    await expect(respond({ config, messages })).rejects.toThrow(
      /^Access denied\. Check the API key for this server\.$/,
    );
  });

  it('handles fragmented UTF-8, SSE comments, multiline data and split reasoning tags', async () => {
    let request;
    const config = await stub(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      request = { url: req.url, body: JSON.parse(body) };
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(': keepalive\r\nevent: message\r\n');
      res.write(token('<thi') + token('nk>private thoughts</th') + token('ink>\n\n'));
      const first = Buffer.from(token('Hi ✦ '));
      const split = first.indexOf('✦') + 1;
      res.write(first.subarray(0, split));
      setTimeout(() => {
        res.write(first.subarray(split, first.length - 1));
        res.end('\ndata: {"choices":\r\ndata: [{"delta":{"content":"[1]"}}]}\r\n\r\ndata: [DONE]');
      }, 5);
    });
    const deltas = [];
    const result = await respond({ config, messages, sources, summary: 'One script', onToken: (d) => deltas.push(d) });
    expect(result).toEqual({ text: 'Hi ✦ [1]' });
    expect(deltas).toEqual(['Hi ✦ ', '[1]']);
    expect(request.url).toBe('/v1/chat/completions');
    expect(request.body.stream).toBe(true);
    expect(request.body.messages[0].content).not.toContain(sources[0].text);
    expect(request.body.messages[1].content).toContain('[1] "lib/hello.js" (starts at line 1)');
    expect(request.body.messages[1].content).toContain(sources[0].text);
    expect(request.body.messages[1].content).toContain('One script');
    expect(messages[0].content).toBe('How does this work?');
  });

  it('streams a JSON fallback as one answer', async () => {
    const config = await stub((req, res) => res.end(json('Works.')));
    const onToken = vi.fn();
    await expect(respond({ config, messages, onToken })).resolves.toEqual({ text: 'Works.' });
    expect(onToken).toHaveBeenCalledExactlyOnceWith('Works.');
  });

  it('retries as JSON once when a server explicitly rejects streaming', async () => {
    const requests = [];
    const config = await stub(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      requests.push(JSON.parse(body).stream);
      if (requests.length === 1) {
        res.writeHead(400).end(JSON.stringify({ error: { message: 'Streaming is not supported' } }));
      } else {
        res.end(json('Ready'));
      }
    });
    await expect(respond({ config, messages })).resolves.toEqual({ text: 'Ready' });
    expect(requests).toEqual([true, false]);
  });

  it('surfaces a safe diagnostic for a provider error mid-stream', async () => {
    const config = await stub((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end(token('First') + 'data: {"error":{"message":"context length exceeded: private details"}}\n\n');
    });
    await expect(respond({ config, messages })).rejects.toThrow(/context window.*conversation\.$/);
  });

  it('cancels an in-progress stream immediately', async () => {
    const config = await stub((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(token('First'));
    });
    const controller = new AbortController();
    const task = respond({ config, messages, signal: controller.signal, onToken: () => controller.abort() });
    await expect(task).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('detects an incomplete stream instead of returning a partial answer', async () => {
    const config = await stub((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end(token('Half a sentence'));
    });
    await expect(respond({ config, messages })).rejects.toThrow(/ended early/);
  });

  it('rejects excessive answer size before forwarding it', async () => {
    const config = await stub((req, res) => res.end(json('x'.repeat(200000))));
    const onToken = vi.fn();
    await expect(respond({ config, messages, onToken })).rejects.toThrow(/size limit/);
    expect(onToken).not.toHaveBeenCalled();
  });
});

describe('whole-file edits', () => {
  it.each(['<meg-file>\n  say("bye");\n</meg-file>', '```js\n  say("bye");\n```'])(
    'keeps the proposed file out of the chat stream, preserving indentation and line endings',
    async (output) => {
      const config = await stub((req, res) => res.end(json(`<think>hidden</think>\n\n${output}`)));
      const onToken = vi.fn();
      const result = await respond({ config, messages, sources, mode: 'edit', onToken });
      expect(result.replacement).toBe('  say("bye");\r\n');
      expect(result.text).toMatch(/review/i);
      expect(onToken).not.toHaveBeenCalled();
    },
  );

  it.each([
    json('<meg-file>\ncut off'),
    json('<meg-file>\npartial\n</meg-file>', 'length'),
    json('```js\nfirst\n```\n```js\nsecond\n```'),
    json('some prose'),
    json('<meg-file>\nsay("hello");\n</meg-file>'),
  ])('rejects ambiguous, incomplete and unchanged proposals', async (response) => {
    const config = await stub((req, res) => res.end(response));
    await expect(respond({ config, messages, sources, mode: 'edit' })).rejects.toThrow();
  });

  it('preserves a byte order mark and missing final newline', async () => {
    const config = await stub((req, res) => res.end(json('<meg-file>\nnew\n\n</meg-file>')));
    const original = { path: 'example.txt', line: 1, text: '\uFEFFold' };
    const result = await respond({ config, messages, sources: [original], mode: 'edit' });
    expect(result.replacement).toBe('\uFEFFnew');
  });

  it('rejects excerpt and multi-file input before a request', async () => {
    const config = { model: 'test' };
    for (const input of [[], [{ ...sources[0], line: 5 }], [...sources, ...sources]]) {
      await expect(respond({ config, messages, mode: 'edit', sources: input })).rejects.toThrow(/one complete file/);
    }
  });
});

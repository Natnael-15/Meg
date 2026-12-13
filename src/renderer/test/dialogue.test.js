// @vitest-environment node
import { createRequire } from 'node:module';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const { chat, observe } = createRequire(import.meta.url)('../../main/scene');
const { wantsSpace } = createRequire(import.meta.url)('../../main/dialogue');
const config = { endpoint: 'http://127.0.0.1:1234/v1', model: 'fixture' };
const jpeg = Buffer.from('one selected window');
const topic = 'Hollow Knight';
const text = 'Have you tried sitting on that bench?';
const media = { text, topic, kind: 'game' };
const answer = (reply) => Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
const fetchMock = vi.fn();
const approveTopic = vi.fn();
const online = { config, lookup: true, automatic: true, approveTopic };
const messages = (index = 0) => JSON.parse(fetchMock.mock.calls[index][1].body).messages;

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(() => {
    throw new Error('Unexpected fetch');
  });
  approveTopic.mockReset().mockResolvedValue(false);
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('casual conversation', () => {
  it('recognizes a direct request for quiet and ignores unrelated mentions', () => {
    for (const phrase of [
      'Meg, please leave me alone.',
      'I’m not in the mood.',
      'I don’t feel like talking',
      'Hey Meg, can you let me focus?',
      'SHHH',
      'I just want to watch this.',
      'I need some space',
      'Stop commenting please.',
      "I'm not feeling it right now",
    ])
      expect(wantsSpace(phrase), phrase).toBe(true);
    for (const phrase of [
      'Find games like A Quiet Place.',
      'Quiet games with friends?',
      'Why does he say “leave me alone”?',
      'I need space on my drive.',
      'I’m not in the mood for puzzles.',
      'No hints please.',
    ])
      expect(wantsSpace(phrase), phrase).toBe(false);
  });

  it('keeps follow-ups local and conversational without screen access', async () => {
    const history = [
      { role: 'user', content: 'I like playing support.' },
      { role: 'assistant', content: 'Who do you usually pick?' },
    ];
    const question = 'What would you suggest?';
    const reply = 'I’d try the healer first so you can keep your team going.';
    fetchMock.mockResolvedValueOnce(answer({ text: reply }));
    expect(await chat({ config, question, history, jpeg, title: 'Unused window' })).toEqual({ text: reply });
    const [system, user] = messages();
    expect(system.content).toContain('cannot see any screen');
    expect(system.content).toContain('No poetry');
    expect(JSON.parse(user.content)).toEqual({ question, recent: history });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('blocks remote chat before sending the text', async () => {
    await expect(
      chat({ config: { ...config, endpoint: 'https://example.org/v1' }, question: 'Hello' }),
    ).rejects.toThrow(/local/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('remembers the subject but removes an old request for quiet from new questions', async () => {
    const history = [
      { role: 'user', content: 'I’m playing Stardew Valley.' },
      { role: 'user', content: 'I’m not in the mood.' },
      { role: 'assistant', content: 'Catch you later.' },
    ];
    fetchMock.mockResolvedValueOnce(answer({ text: 'You could try the forest farm.' }));
    await chat({ config, history, question: 'Which farm should I pick?' });
    expect(JSON.parse(messages()[1].content).recent).toEqual(history.slice(0, 1));
  });

  it('recognizes requests for space and avoids a trailing question or lookup', async () => {
    fetchMock.mockResolvedValueOnce(answer({ ...media, text: 'Enjoy your game. Want any tips?' }));
    expect(await chat({ ...online, question: 'I’m not feeling chatty, just playing Hollow Knight.' })).toEqual({
      text: 'Enjoy your game.',
    });
    expect(approveTopic).not.toHaveBeenCalled();
    expect(messages()[0].content).toContain('give them space');
  });

  it('leaves room after a check-in but still answers a manual Look request', async () => {
    const history = [{ role: 'assistant', content: 'How’s the game going?' }];
    fetchMock.mockResolvedValueOnce(answer(media)).mockResolvedValueOnce(answer(media));
    expect(await observe({ jpeg, config, auto: true, history })).toEqual({ text: '' });
    expect(messages()[0].content).toContain('Do not ask another question');
    expect(await observe({ jpeg, config, auto: false, history })).toEqual({ text });
    expect(messages(1)[0].content).toContain('asked you to look');
  });

  it('drops canned, verse and sprawling proactive comments with no second model request', async () => {
    const replies = [
      'Great job!',
      'A field of green,\nA sight unseen,\nAn endless dream.',
      'A tapestry of colors unfolds.',
      'word '.repeat(60),
    ];
    for (const value of replies) {
      fetchMock.mockResolvedValueOnce(answer({ ...media, text: value }));
      expect(await observe({ ...online, jpeg, auto: true, title: topic + ' - live' })).toEqual({ text: '' });
    }
    expect(fetchMock).toHaveBeenCalledTimes(replies.length);
    expect(approveTopic).not.toHaveBeenCalled();
  });

  it('rewrites a direct answer in plain language once, without re-sending the screenshot', async () => {
    const draft = 'A cloud floats high,\nAcross the sky,\nAs birds go by.';
    const reply = 'There’s one cloud above the birds.';
    fetchMock.mockResolvedValueOnce(answer({ text: draft })).mockResolvedValueOnce(answer({ ...media, text: reply }));
    expect(await observe({ ...online, jpeg, question: 'What’s above the birds?' })).toEqual({ text: reply });
    expect(messages(1)[0].content).toContain('plain conversational language');
    expect(JSON.stringify(messages(1))).not.toContain('image_url');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(approveTopic).not.toHaveBeenCalled();
  });
});

describe('companion topic scope', () => {
  it('retries missing titles only for explicit requests and checks the same approval gate', async () => {
    fetchMock.mockResolvedValueOnce(answer({ text })).mockResolvedValueOnce(answer({ topic, kind: 'game' }));
    await chat({ ...online, question: 'Look up Hollow Knight for me.' });
    expect(approveTopic).toHaveBeenCalledExactlyOnceWith(topic, 'game');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(messages(1)[1].content)).toEqual({ question: 'Look up Hollow Knight for me.' });
    fetchMock
      .mockResolvedValueOnce(answer({ text }))
      .mockResolvedValueOnce(answer({ topic: 'Some other game', kind: 'game' }));
    await chat({ ...online, question: 'Look up Hollow Knight for me.' });
    expect(approveTopic).toHaveBeenCalledOnce();
  });
  it('looks up a matching public title and credits its provider on the final message', async () => {
    const reply = 'The game lets you save by resting on a bench.';
    approveTopic.mockResolvedValueOnce(true);
    fetchMock
      .mockResolvedValueOnce(answer(media))
      .mockResolvedValueOnce(Response.json({ items: [{ type: 'app', id: 17, name: topic }] }))
      .mockResolvedValueOnce(
        Response.json({
          17: {
            success: true,
            data: { type: 'game', name: topic, steam_appid: 17, short_description: 'Rest at a bench to save.' },
          },
        }),
      )
      .mockResolvedValueOnce(answer({ text: reply }));
    const result = await observe({ ...online, jpeg, title: 'Hollow Knight — Walkthrough' });
    expect(result).toEqual({ text: reply, topic, source: 'Steam', link: 'https://store.steampowered.com/app/17/' });
    expect(approveTopic).toHaveBeenCalledExactlyOnceWith(topic, 'game');
    const search = new URL(fetchMock.mock.calls[1][0]);
    expect(search.hostname).toBe('store.steampowered.com');
    expect(search.searchParams.get('term')).toBe(topic);
    expect(search.href).not.toContain('Walkthrough');
    expect(JSON.stringify(messages(3))).not.toContain('image_url');
    expect(JSON.parse(messages(3)[1].content).excerpt).toContain('Rest at a bench');
  });

  it('allows exact media titles independently recognized without supplying window metadata to the model', async () => {
    fetchMock.mockResolvedValueOnce(answer(media));
    await observe({ ...online, jpeg, title: topic });
    expect(JSON.parse(messages()[1].content[1].text)).not.toHaveProperty('title');
    expect(approveTopic).toHaveBeenCalledExactlyOnceWith(topic, 'game');
  });

  it('limits automatic media topics to evidence in the current question or title', async () => {
    const history = [{ role: 'user', content: 'I used to play Hollow Knight.' }];
    const cases = [
      { title: 'Some other game' },
      { title: 'Hollow Knightmare' },
      { title: topic, kind: 'general' },
      { title: 'Customer meeting – Hollow Knight' },
      { question: 'Can you look up my friend Hollow Knight?' },
      { question: 'Don’t look up Hollow Knight.' },
      { question: 'Keep this local. My favorite game is Hollow Knight.' },
      { question: "Please don't send this online, my favorite game is Hollow Knight." },
      { title: 'Hollow Knight – Internal Draft.xlsx – Excel' },
      { title: 'Hollow Knight – Microsoft Word' },
      { title: 'Hollow Knight – Some other app' },
      { question: 'Look up Hollow Knight', kind: 'url' },
      { question: 'Look up Hollow Knight', kind: [] },
    ];
    for (const { kind = 'game', ...options } of cases) {
      fetchMock.mockResolvedValueOnce(answer({ ...media, kind }));
      expect(await observe({ ...online, jpeg, history, ...options })).toEqual({ text });
    }
    expect(approveTopic).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(cases.length);
  });

  it('checks a requested TV or music title, and keeps unrelated text-chat topics local', async () => {
    for (const [title, kind] of [
      ['Severance', 'show'],
      ['Blinding Lights', 'music'],
    ]) {
      fetchMock.mockResolvedValueOnce(answer({ text, topic: title, kind }));
      await chat({ ...online, question: 'When did ' + title + ' come out?' });
      expect(approveTopic).toHaveBeenLastCalledWith(title, kind);
    }
    fetchMock.mockResolvedValueOnce(answer(media));
    await chat({ ...online, automatic: false, question: 'What should I have for lunch?' });
    expect(approveTopic).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('with automatic media enabled, only proposes a general topic on an explicit request', async () => {
    const general = answer({ text: 'That’s a solar eclipse.', topic: 'Solar eclipse', kind: 'general' });
    fetchMock
      .mockResolvedValueOnce(general.clone())
      .mockResolvedValueOnce(general.clone())
      .mockResolvedValueOnce(general);
    await observe({ ...online, jpeg, title: 'Solar eclipse - Video' });
    await chat({ ...online, question: 'I saw a solar eclipse today.' });
    expect(approveTopic).not.toHaveBeenCalled();
    await chat({ ...online, question: 'Look up solar eclipse for me.' });
    expect(approveTopic).toHaveBeenCalledExactlyOnceWith('Solar eclipse', 'general');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

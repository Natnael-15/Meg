// @vitest-environment node
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { reference, validReferenceLink, isPublicTitle } = createRequire(import.meta.url)('../../main/scene-transport');
const wiki = { query: { pages: [{ ns: 0, extract: 'An alternate source.' }] } };
const topic = 'Sunset Valley';
const steamMatch = { type: 'app', name: topic + '™', id: 456 };
const steamDetails = {
  type: 'game',
  name: topic,
  steam_appid: 456,
  short_description: 'Explore a <b>world</b> of forests &amp; lakes. https://untrusted.test',
  genres: [{ description: 'Adventure' }],
  categories: [{ description: 'Online Co-op' }, { description: 'Steam Trading Cards' }],
  website: 'https://untrusted.test',
};
let fetch;
const result = (data) => fetch.mockResolvedValueOnce(Response.json(data));
const url = (index) => new URL(fetch.mock.calls[index][0]);

beforeEach(() => {
  fetch = vi.fn(() => {
    throw Error('Unexpected request');
  });
  vi.stubGlobal('fetch', fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('Companion reference sources', () => {
  it('matches the exact game and verifies both its title and ID on Steam', async () => {
    result({ items: [{ ...steamMatch, id: 987, name: topic + ' II' }, steamMatch] });
    result({ 456: { success: true, data: steamDetails } });
    const game = await reference(topic, undefined, 'game');
    expect(game).toEqual({
      source: 'Steam',
      link: 'https://store.steampowered.com/app/456/',
      excerpt: 'Sunset Valley · Adventure · Online Co-op · Explore a world of forests & lakes.',
    });
    expect(validReferenceLink(game.source, game.link)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(url(0).searchParams.get('term')).toBe(topic);
    expect(url(1).searchParams.get('appids')).toBe('456');
    expect(url(1).searchParams.has('term')).toBe(false);
    for (const [input, options] of fetch.mock.calls) {
      expect(new URL(input).origin).toBe('https://store.steampowered.com');
      expect(options).toMatchObject({
        method: 'GET',
        redirect: 'manual',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      });
      expect(options.headers.Authorization).toBeUndefined();
      expect(options.body).toBeUndefined();
    }
  });

  it('falls back on mismatched details, never treating DLC as the game', async () => {
    for (const mismatch of [{ steam_appid: 230 }, { name: topic + ' Mini' }, { type: 'dlc' }]) {
      result({ items: [steamMatch] });
      result({ 456: { success: true, data: { ...steamDetails, ...mismatch } } });
      result(wiki);
      expect(await reference(topic, undefined, 'game')).toMatchObject({ source: 'Wikipedia' });
    }
    expect(fetch).toHaveBeenCalledTimes(9);
  });

  it('never sends another term or accepts an untrusted search URL on a miss', async () => {
    result({
      items: [
        { ...steamMatch, id: '0&next=evil' },
        { ...steamMatch, name: topic + ' Story' },
      ],
      url: 'https://untrusted.test',
    });
    result(wiki);
    expect(await reference(topic, undefined, 'game')).toEqual({
      source: 'Wikipedia',
      link: 'https://en.wikipedia.org/wiki/Sunset_Valley',
      excerpt: 'An alternate source.',
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(url(1).origin).toBe('https://en.wikipedia.org');
    expect(url(1).searchParams.get('titles')).toBe(topic);
  });

  it('uses first-season metadata without spoilers and constructs a numeric Apple link', async () => {
    const series = {
      collectionType: 'TV Season',
      artistName: topic,
      artistId: 99,
      primaryGenreName: 'Comedy',
      collectionViewUrl: 'https://untrusted.test',
      longDescription: 'Do not reveal the ending.',
    };
    result({
      results: [
        { ...series, collectionName: topic + ', Season 2', collectionId: 3 },
        { ...series, collectionName: topic + ', Season 1', collectionId: 2, trackCount: 12, releaseDate: '2025-07-01' },
      ],
    });
    const show = await reference(topic, undefined, 'show');
    expect(show).toEqual({
      source: 'Apple TV',
      link: 'https://itunes.apple.com/us/tv-season/id2',
      excerpt: 'Sunset Valley, Season 1 · 12 episodes · Comedy · 2025',
    });
    expect(validReferenceLink(show.source, show.link)).toBe(true);
    expect(url(0).origin).toBe('https://itunes.apple.com');
    expect(url(0).searchParams.get('term')).toBe(topic);
  });

  it('declines ambiguous films and disambiguation pages', async () => {
    const film = { kind: 'feature-movie', trackName: topic, trackId: 123, artistName: 'Director' };
    result({ results: [film] });
    const movie = await reference(topic, undefined, 'show');
    expect(validReferenceLink(movie.source, movie.link)).toBe(true);
    expect(movie.link).toBe('https://itunes.apple.com/us/movie/id123');
    result({ results: [film, { ...film, trackId: 124 }] });
    result({ query: { pages: [{ ns: 0, extract: 'Ambiguous.', pageprops: { disambiguation: '' } }] } });
    expect(await reference(topic, undefined, 'show')).toBeNull();
  });

  it('distinguishes an exact artist and song from covers', async () => {
    const song = {
      kind: 'song',
      artistName: 'Atlas',
      artistId: 1,
      trackName: topic,
      trackId: 20,
      collectionName: 'All These Lakes',
    };
    const cover = { ...song, artistName: 'Nova', artistId: 2, trackId: 21 };
    result({ results: [cover, song] });
    result(wiki);
    expect(await reference(topic, undefined, 'music')).toMatchObject({ source: 'Wikipedia' });
    result({ results: [cover, song] });
    const track = await reference(topic + ' Atlas', undefined, 'music');
    expect(track.excerpt).toBe('Atlas · Sunset Valley · All These Lakes');
    expect(track.link).toBe('https://music.apple.com/us/song/20');
    expect(validReferenceLink(track.source, track.link)).toBe(true);
    result({
      results: [{ artistType: 'Artist', artistName: 'Atlas', artistId: 1 }, song, { ...cover, trackName: 'Basalt' }],
    });
    const artist = await reference('Atlas', undefined, 'music');
    expect(artist.excerpt).toBe('Atlas · Sunset Valley');
    expect(artist.link).toBe('https://music.apple.com/us/artist/1');
    expect(validReferenceLink(artist.source, artist.link)).toBe(true);
  });

  it('blocks malformed topics before dispatch, including delimited data and disguised numbers', async () => {
    for (const title of [
      null,
      42,
      '',
      topic + '\n',
      'my token',
      'C:\\secret',
      'call 123-123-123',
      'name@email.test',
      'user id',
      'https://example.org',
      'one|two',
      'a'.repeat(40),
      ['title'],
    ]) {
      expect(isPublicTitle(title)).toBe(false);
      expect(await reference(title, undefined, 'show')).toBeNull();
    }
    expect(await reference(topic, undefined, 'untrusted')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('requires a canonical source-specific article or numeric catalog link', () => {
    const link = 'https://en.wikipedia.org/wiki/Fran%C3%A7ais';
    expect(validReferenceLink('Wikipedia', link)).toBe(true);
    for (const [source, input] of [
      ['Wikipedia', link + '?option=1'],
      ['Wikipedia', link + '#here'],
      ['Wikipedia', link + '%2F..'],
      ['Wikipedia', link + '%'],
      ['Steam', link],
      ['Steam', 'https://store.steampowered.com/app/56/#id'],
      ['Steam', 'https://store.steampowered.com.evil.test/app/123/'],
      ['Apple Music', 'https://music.apple.com@evil.test/us/song/123'],
      ['Apple TV', 'https://itunes.apple.com/us/movie/id0'],
      ['Apple TV', 'itms://itunes.apple.com/us/movie/id13'],
      ['Website', link],
      ['Wikipedia', undefined],
    ])
      expect(validReferenceLink(source, input)).toBe(false);
  });

  it('can use the same exact title on Wikipedia when a catalog is unavailable', async () => {
    for (const failure of [new Response('', { status: 503 }), new Response('not JSON')]) {
      fetch.mockResolvedValueOnce(failure);
      result(wiki);
      expect(await reference(topic, undefined, 'music')).toMatchObject({ source: 'Wikipedia' });
    }
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(url(0).searchParams.get('term')).toBe(topic);
    expect(url(1).searchParams.get('titles')).toBe(topic);
  });

  it('bounds responses, refuses redirects and never follows a cancelled request', async () => {
    fetch.mockResolvedValueOnce(new Response('', { status: 302, headers: { Location: 'https://untrusted.test' } }));
    await expect(reference(topic, undefined, 'game')).rejects.toThrow(/redirect/);
    result({ results: [], extra: 'a'.repeat(69000) });
    await expect(reference(topic, undefined, 'show')).rejects.toThrow(/too large/);
    await expect(reference(topic, AbortSignal.abort(), 'show')).rejects.toMatchObject({ name: 'AbortError' });
    const controller = new AbortController();
    fetch.mockImplementationOnce(async () => {
      controller.abort();
      return Response.json({ items: [steamMatch] });
    });
    await expect(reference(topic, controller.signal, 'game')).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

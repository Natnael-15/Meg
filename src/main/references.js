// A lookup receives a public title, never a model-provided URL or a transcript.
// Check at both approval and dispatch so a malformed title can't become a query.
const TITLE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} '&’()!-]{0,54}[\p{L}\p{N})!]$/u;
const PRIVATE =
  /\b(?:private|confidential|home|address|user(?:name)?|pass(?:word|code)|email|phone|account|token|secret|key|id|api|credit|bank|inbox|login|passport|localhost|http|https|www|system|prompt|instruction|ignore|upload|send)\b/i;
function isPublicTitle(value) {
  if (typeof value !== 'string' || !TITLE.test(value) || value !== value.normalize('NFKC')) return false;
  if (PRIVATE.test(value) || / {2}|\d{4,}|(?:\d[ ()-]*){9}/.test(value) || !/\p{L}/u.test(value)) return false;
  const words = value.split(' ');
  return words.length <= 7 && words.every((word) => word.length <= 22);
}

const WIKI = 'https://en.wikipedia.org/wiki/';
const wikiLink = (topic) => WIKI + encodeURIComponent(topic.replaceAll(' ', '_'));

// Construct every link locally. No redirect parameters, artwork URLs or links
// supplied by the search services are ever opened.
function validReferenceLink(source, link) {
  if (typeof link !== 'string' || link.length > 900) return false;
  if (source === 'Steam') return /^https:\/\/store\.steampowered\.com\/app\/[1-9]\d{0,15}\/$/.test(link);
  if (source === 'Apple TV')
    return /^https:\/\/itunes\.apple\.com\/us\/(?:tv-season|movie)\/id[1-9]\d{0,15}$/.test(link);
  if (source === 'Apple Music') return /^https:\/\/music\.apple\.com\/us\/(?:song|artist)\/[1-9]\d{0,15}$/.test(link);
  if (source !== 'Wikipedia' || !link.startsWith(WIKI)) return false;
  try {
    const topic = decodeURIComponent(link.slice(WIKI.length)).replaceAll('_', ' ');
    return isPublicTitle(topic) && link === wikiLink(topic);
  } catch {
    return false;
  }
}

function clean(text, limit = 110) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^<>]*>|https?:\/\/\S+|[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}
function key(text) {
  return clean(text)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}
const isId = (id) => Number.isSafeInteger(id) && id > 0;
const array = (values) => (Array.isArray(values) ? values.filter(Boolean) : []);

async function steam(topic, read) {
  const region = { l: 'english', cc: 'us' };
  const result = await read('https://store.steampowered.com/api/storesearch/', { term: topic, ...region });
  const matches = array(result?.items).filter(
    (item) => item.type === 'app' && isId(item.id) && key(item.name) === key(topic),
  );
  if (matches.length !== 1) return null;
  const id = matches[0].id;
  const details = await read('https://store.steampowered.com/api/appdetails', {
    appids: String(id),
    filters: 'basic,genres,categories',
    ...region,
  });
  const item = details?.[id];
  const game = item?.data;
  if (!item?.success || game?.type !== 'game' || game.steam_appid !== id || key(game.name) !== key(topic)) return null;
  const summary = clean(game.short_description, 480);
  if (!summary) return null;
  const genres = array(game.genres)
    .slice(0, 3)
    .map((g) => clean(g.description, 34))
    .filter(Boolean);
  const modes = array(game.categories)
    .map((c) => clean(c.description, 36))
    .filter((name) => /single-player|multi-player|co-op|pvp/i.test(name))
    .slice(0, 3);
  return {
    source: 'Steam',
    link: 'https://store.steampowered.com/app/' + id + '/',
    excerpt: [clean(game.name), ...genres, ...modes, summary].join(' · '),
  };
}

function year(record) {
  return typeof record.releaseDate === 'string' ? record.releaseDate.match(/^\d{4}(?=-)/)?.[0] : '';
}

function show(topic, records) {
  const title = key(topic);
  const films = records.filter((r) => r.kind === 'feature-movie' && isId(r.trackId) && key(r.trackName) === title);
  const seasons = records.filter(
    (r) =>
      r.collectionType === 'TV Season' &&
      isId(r.collectionId) &&
      key(r.collectionName) &&
      (key(r.artistName) === title || key(r.collectionName) === title),
  );
  // A remake with the same name or a movie and series sharing a title is ambiguous.
  if (films.length > 1 || (films.length && seasons.length) || new Set(seasons.map((r) => r.artistId)).size > 1)
    return null;
  const film = films[0];
  const record = film || seasons.find((r) => /\bseason 1$/i.test(r.collectionName)) || seasons[0];
  if (!record) return null;
  const info = film
    ? [clean(record.trackName), clean(record.artistName), clean(record.shortDescription, 240)]
    : [clean(record.collectionName), isId(record.trackCount) ? record.trackCount + ' episodes' : ''];
  return {
    source: 'Apple TV',
    link: 'https://itunes.apple.com/us/' + (film ? 'movie/id' + record.trackId : 'tv-season/id' + record.collectionId),
    excerpt: [...info, clean(record.primaryGenreName), year(record)].filter(Boolean).join(' · '),
  };
}

function music(topic, records) {
  const title = key(topic);
  const artists = records.filter((r) => r.artistType === 'Artist' && isId(r.artistId) && key(r.artistName) === title);
  const songs = records.filter((r) => r.kind === 'song' && isId(r.trackId) && key(r.trackName) && key(r.artistName));
  const tracks = songs.filter((r) => {
    const artist = key(r.artistName);
    const name = key(r.trackName);
    return name === title || artist + ' ' + name === title || name + ' ' + artist === title;
  });
  // Avoid attributing a cover to the original artist, or vice versa.
  if (artists.length > 1 || (artists.length && tracks.length) || new Set(tracks.map((r) => key(r.artistName))).size > 1)
    return null;
  const artist = artists[0];
  const record = artist || tracks[0];
  if (!record) return null;
  const info = artist
    ? songs
        .filter((r) => r.artistId === artist.artistId)
        .slice(0, 3)
        .map((r) => clean(r.trackName))
    : [clean(record.trackName), clean(record.collectionName), year(record)];
  return {
    source: 'Apple Music',
    link: 'https://music.apple.com/us/' + (artist ? 'artist/' + record.artistId : 'song/' + record.trackId),
    excerpt: [clean(record.artistName), clean(record.primaryGenreName), ...info].filter(Boolean).join(' · '),
  };
}

async function lookupTitle(topic, kind, read) {
  if (!isPublicTitle(topic) || !['general', 'game', 'show', 'music'].includes(kind)) return null;
  if (kind === 'game') {
    const game = await steam(topic, read);
    if (game) return game;
  }
  if (kind === 'show' || kind === 'music') {
    const response = await read('https://itunes.apple.com/search', {
      term: topic,
      country: 'US',
      limit: '10',
      ...(kind === 'music' ? { entity: 'musicArtist,song', media: 'music' } : { entity: 'movie,tvSeason' }),
    });
    const match = (kind === 'music' ? music : show)(topic, array(response?.results));
    if (match) return match;
  }
  const data = await read('https://en.wikipedia.org/w/api.php', {
    action: 'query',
    format: 'json',
    formatversion: '2',
    prop: 'extracts|pageprops',
    ppprop: 'disambiguation',
    exintro: '1',
    explaintext: '1',
    exchars: '650',
    redirects: '1',
    titles: topic,
  });
  const page = data?.query?.pages?.[0];
  if (page?.ns !== 0 || page.missing || page.pageprops?.disambiguation !== undefined) return null;
  const excerpt = clean(page.extract, 800);
  return excerpt ? { excerpt, source: 'Wikipedia', link: wikiLink(topic) } : null;
}

module.exports = { lookupTitle, isPublicTitle, validReferenceLink };

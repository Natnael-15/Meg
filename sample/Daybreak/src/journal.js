const KEY = 'daybreak.entries';

export function loadEntries(storage) {
  return JSON.parse(storage.getItem(KEY) || '[]');
}

export function saveEntry(storage, place, note) {
  const entry = { place, note, date: new Date().toISOString() };
  const entries = [entry, ...loadEntries(storage)];
  storage.setItem(KEY, JSON.stringify(entries));
  return entries;
}

export function searchEntries(entries, query) {
  const term = query.toLowerCase();
  return entries.filter(({ place, note }) => [place, note].some((value) => value.toLowerCase().includes(term)));
}

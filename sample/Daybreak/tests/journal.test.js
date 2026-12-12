import test from 'node:test';
import assert from 'node:assert/strict';
import { saveEntry, searchEntries, loadEntries } from '../src/journal.js';

test('entries persist and search ignores case', () => {
  const store = new Map();
  const storage = { getItem: (key) => store.get(key), setItem: (key, value) => store.set(key, value) };
  saveEntry(storage, 'Kyoto', 'Morning walk');
  saveEntry(storage, 'Kanazawa', 'Snow at dawn');
  const entries = loadEntries(storage);
  assert.equal(entries[0].place, 'Kanazawa');
  assert.equal(searchEntries(entries, 'WALK')[0].place, 'Kyoto');
});

import { loadEntries, saveEntry, searchEntries } from './journal.js';

const form = document.querySelector('form');
const search = document.querySelector('#search');
const list = document.querySelector('ol');

function render() {
  const entries = searchEntries(loadEntries(localStorage), search.value);
  list.replaceChildren();
  for (const { place, note, date } of entries) {
    const item = document.createElement('li');
    const label = document.createElement('strong');
    label.textContent = place;
    item.append(label, ' · ', new Date(date).toLocaleDateString(), ' — ', note);
    list.append(item);
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(form);
  saveEntry(localStorage, data.get('place'), data.get('note'));
  form.reset();
  search.value = '';
  render();
});
search.addEventListener('input', render);
render();

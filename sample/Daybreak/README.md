# Daybreak

A pocket journal for recording the places you visit. Save a place and a note, then search your travel log by either field. Entries live in local storage under the key `daybreak.entries`.

## Run it

Run `npm start` with Node.js installed. Open the local address shown in the terminal. The server uses the serve package through npx. Run `npm test` for the journal tests.

## Structure

- `src/main.js` handles the form and renders matching entries.
- `src/journal.js` handles search and persistence.
- `notes.md` tracks the next changes.

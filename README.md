<p align="center">
  <img src="./assets/launch.gif" alt="Meg — the sun rises over a blue mountain valley as a fox appears" width="840">
</p>

<h1 align="center">Meg</h1>
<p align="center"><strong>A desktop companion for your code and the conversations in between.</strong></p>

<p align="center">
  <a href="https://github.com/Natnael-15/Meg/actions/workflows/ci.yml"><img alt="Build checks" src="https://github.com/Natnael-15/Meg/actions/workflows/ci.yml/badge.svg?branch=master"></a>
  <a href="./package.json"><img alt="Version 3.3.0" src="https://img.shields.io/badge/Meg-3.3.0-e65c2e"></a>
  <a href="./LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-355e7a"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#folders-and-conversations">Folders and conversations</a> ·
  <a href="#standby">Standby</a> ·
  <a href="#connect-a-model">Models</a> ·
  <a href="#privacy-and-controls">Privacy</a> ·
  <a href="#development">Development</a>
</p>

Open a repository you haven’t touched in months. Meg can show you where the app starts, walk you through recent changes and take you straight to the lines behind an answer. Start a separate chat to brainstorm a bookshop name. When you close the workspace, a little fox can stay on your desktop.

## Quick start

With Node.js 22.14 or newer and npm installed, run these commands from the repository root.

```sh
npm ci
npm start
```

Pick a companion or choose **Skip setup**. Meg opens **Daybreak**, a working travel journal copied into your local profile. You can explore it, edit a file and run its tests without an account or a model.

> **Try this first**<br>
> Select **Project brief** and follow a numbered citation. The source inspector opens at the line Meg used. Press <kbd>Esc</kbd> to return to the chat.

## Folders and conversations

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/night.png">
  <img alt="Meg showing Canopy, Orbit and Daybreak with their chats nested underneath, followed by two independent conversations" src="./assets/home.png" width="100%">
</picture>

| To start… | Use the sidebar |
| --- | --- |
| **A project** | Choose the folder-plus button beside **Folders**. Click the folder name to return later, or the arrow to fold its chats away. |
| **A chat about your code** | Click the pencil beside the project. Its chats sit underneath it and share the project’s notes. **Files**, **Changes** and **Notes** are in the top bar. |
| **A conversation without a folder** | Choose **New chat**. Meg shows **No folder** and files the chat under **Conversations**, below your projects. Meg sends your words and recent turns from that chat to the [connected model](#connect-a-model). Project files and notes stay out. |

Meg names each chat locally from your first request. A simple greeting leaves the title open for your next message. Use **…** on a chat to rename or delete it. Switch between folders and your unsent drafts stay in place until you quit.

<details>
<summary><strong>See a conversation outside a project</strong></summary>

![Meg suggests three names for a seaside bookshop, with Bookshop name selected under Conversations](./assets/conversation.png)

</details>

**Find your way back** with <kbd>Ctrl</kbd> + <kbd>K</kbd>. Search matches folder names and chat titles across your library, plus messages and filenames in the current workspace. To search inside project files, choose **Search** in the composer.

## From a question to a tested change

Daybreak’s journal search treats spaces around a word as part of the query. Try fixing it in your local copy.

1. **Find it.** In **Search** mode ask `Where is search implemented?` and open `src/journal.js`.
2. **Edit it.** Choose **Edit** and change `query.toLowerCase()` to `query.trim().toLowerCase()`. With a [connected model](#connect-a-model), choose **Ask Meg to edit** and describe the change instead.
3. **Check it.** Read the diff, choose **Apply change**, then **Run tests**. Review the command before approving it. To undo, reopen the diff from **Changes** before quitting.
4. **Leave a trail.** Save a decision in **Notes**. Click the pencil beside **Daybreak**, choose **Write handoff** and download the result as Markdown.

| Follow a citation | Review the diff |
| :---: | :---: |
| [![Project brief with a highlighted line of source](./assets/brief.png)](./assets/brief.png) | [![A local model proposes trimming whitespace in journal search](./assets/review.png)](./assets/review.png) |

<details>
<summary><strong>What the project tools do</strong></summary>

| Tool | What it does |
| --- | --- |
| Project brief | Finds entry points, nearby imports, tests, scripts and documentation. |
| Search | Ranks filenames and lines locally. Common questions about getting started, recent work or next steps open the corresponding report. |
| Review changes | Reads Git status and recent commits. Flags possible merge conflicts, skipped tests, breakpoints and unfinished work in diff previews. |
| Write handoff | Collects changes, recent commits, tasks, project notes and the last test result into a Markdown summary. |
| Ask | Streams a model response grounded in project excerpts. Click citations to inspect their sources. |
| Edit | Proposes a replacement for one pinned file. Check the diff, then apply or reject it. |

</details>

## Standby

<p align="center"><img src="./assets/companion.gif" width="840" alt="Ember the fox, Pip the bluebird, Moss the forest spirit and Ink the spider move and speak in four different speech bubbles"></p>

Pick **Ember**, **Pip**, **Moss** or **Ink** by clicking the character beside **Standby**. Turn on the switch and close the workspace with **×**. Your companion will wander along the edges of your display. Drag her out of the way or give her a flick.

- **Click** for a chat bubble. With a local model connected, you can talk right there.
- **Double-click** to return to the workspace. The mountain scene plays on a fresh launch, so coming back from Standby is quick.
- **Right-click** the companion or tray icon to pin her in place, mute the chime, let clicks pass through or quit. You can always turn click-through off in the tray.

<details>
<summary><strong>First launch and companion preferences</strong></summary>

![Choose a companion and set permissions on first launch](./assets/welcome.png)

Meg remembers these choices. Click **Standby** to change them later. Click anywhere during the opening scene or press <kbd>Esc</kbd> to skip it. Meg respects your system’s reduced-motion setting.

</details>

<details>
<summary><strong>Share one window for a game or video</strong></summary>

Connect a local model that understands images in **Settings**. Open **Standby → Window sharing → Choose window** and select a window with a unique title. Close the workspace. Try asking which visible character might suit your play style, or leave the bubble closed and let Meg occasionally comment on what she sees.

Sharing is off by default. When enabled, Meg takes a small snapshot of the selected window shortly after entering standby, then checks every 90 seconds by default. Choose **Only when asked** for manual snapshots, or set an interval of 45 seconds to 3 minutes. Similar frames skip model processing. Local vision can use substantial CPU, GPU and memory. Games in exclusive fullscreen and protected video may be unavailable.

**Want some space?** Meg spaces out comments after two go unanswered. Tap the bell or tell her “let me focus” for 30 minutes without automatic snapshots or comments. You can still ask questions. Tap the bell again to end quiet time early.

The green eye pauses observation entirely. Returning to the workspace, locking the computer or a detected window title change ends sharing. Meg keeps the short companion conversation in memory and does not save snapshots. Images and, in some modes, window titles go to the selected local model. Use a server you trust and avoid sensitive windows.

</details>

<details>
<summary><strong>Choose when Meg can look things up online</strong></summary>

Meg remembers the **Online lookups** choice from setup. Change it in **Standby** at any time. Existing users who enabled lookups in 3.1 start with **Ask first**.

| Setting | What leaves the device |
| --- | --- |
| Off | No companion lookup requests. This is the default. |
| Ask first | Meg shows you a proposed public topic and the services she might use. You approve each lookup. |
| Automatic | Meg can send matching game, show and music titles from your current message or shared window title without asking again. General topics still need a direct request and approval. |

Lookups use Steam for games, Apple for shows and music, and Wikipedia for other topics or missing matches. Only the proposed title and catalog identifiers go to those services. A title can still reveal what you’re watching or playing. Follow the source link in the bubble to check a result. Catalogs can miss a title, and local models can make mistakes about gameplay or context.

</details>

## Connect a model

Connect a chat model for standalone conversations, **Ask** and assisted edits. On first use, Meg checks the local model lists for LM Studio and Ollama. To change the selection, open **Settings**, choose a server, select **Find models**, then **Save model**. An 8K or larger context window gives the project material room alongside the conversation.

| Server | What to set up |
| --- | --- |
| LM Studio | Load a chat model and start the server on port 1234. If Meg finds the LM Studio CLI, Settings can start the loopback server for you. |
| Ollama | Run Ollama locally on port 11434 with a chat model installed. |
| Custom | Use a server with OpenAI-compatible chat completions. Enter the base URL, model ID and any required key. Remote servers require HTTPS and a key. |

**Use offline only** disconnects the model and clears its stored key. Project reports, search, manual edits and test runs stay available.

## Privacy and controls

Window sharing and online lookups are off by default. You can give the desktop companion permission to look up media titles automatically. Remote chat requests have a separate confirmation for each turn.

<details>
<summary><strong>Files, context limits and model requests</strong></summary>

- **Project files.** The index covers up to 2,000 UTF-8 files, 256 KiB per file and 24 MiB total. It skips generated directories, links, ignored paths and common sensitive filenames. Filename rules cannot detect secrets inside ordinary files. Large or incomplete scans can omit relevant material.
- **Context.** Ask prioritizes up to four pinned files and selects at most six excerpts, roughly 10,000 characters in total. Edit uses one complete file of up to 16,000 characters. Both can include recent conversation turns and project notes. Numbered links help you check an answer against the current file. A model can still be wrong.
- **Network.** Remote model requests need a confirmation for each turn. Review the destination and sources. A local server can itself forward requests, so choose a server you trust. API keys use Electron’s OS-backed storage where available. Otherwise they last only for the session.

</details>

<details>
<summary><strong>Edits, commands and local history</strong></summary>

- **Writes.** An accepted edit replaces the selected file. Meg checks the original before writing and checks again before undoing. Pending diffs, drafts and undo history live in memory. The engine keeps up to 64 recent proposals per project. Use Git for lasting history.
- **Commands.** Run tests requires a Node.js installation with npm and a `test` script. It runs that project code with your account permissions, including file and network access. Only approve projects you trust. Meg skips pretest and posttest hooks, limits the run to 90 seconds and retains the latest 32,000 output characters. Output stays local unless you choose to send it.
- **Storage.** Meg 3 uses a separate `Meg Studio` profile in the OS application data directory. Chats and notes are local JSON files and can include source text. Choose **… → Forget project** beside a folder and confirm to delete its stored chats and notes. The project files stay in place.

</details>

<details>
<summary><strong>Upgrading from Meg 2</strong></summary>

Meg 3 starts fresh. It leaves the earlier profile alone and does not import old chats or launch previous automations, Telegram connections, plugins or MCP servers. The earlier desktop app remains available at the [v2.0.0-beta](https://github.com/Natnael-15/Meg/tree/v2.0.0-beta) tag.

</details>

## Development

The React renderer communicates through a [narrow preload bridge](./src/preload/index.js). The Electron main process owns [file access and edit decisions](./src/main/project.js), [project reports](./src/main/brief.js), [model turns](./src/main/turn.js), [test execution](./src/main/check.js) and [session storage](./src/main/profile.js). The companion uses a [separate bridge](./src/preload/companion.js) for [movement](./src/main/roaming.js) and [window observation](./src/main/observer.js).

<details>
<summary><strong>Build, test and package Meg</strong></summary>

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite and Electron for local development. |
| `npm run lint` | Check the main process, preload bridge, UI and tests. |
| `npm test` | Run the Vitest suite, including isolated Git fixtures, streamed HTTP responses, renderer behavior and npm subprocess checks. |
| `npm run renderer:build` | Build the renderer into `dist/renderer`. |
| `npm run smoke` | Exercise Electron with an isolated sample profile after building the renderer. |
| `npm run smoke:library` | Open two temporary folders, check standalone chat isolation, restore an older profile, rename and delete chats, then verify the library across a full restart. |
| `npm run smoke:live` | Exercise the Daybreak workflow using a running local chat model. This expects a specific answer and edit on the sample. |
| `npm run smoke:companion` | Check the standby switch, close and restore, bubble, sound and movement controls in an isolated Electron profile. |
| `npm run smoke:companion -- --live` | Ask a local vision model about a test window containing the Daybreak landscape. |
| `npm run smoke:companion -- --lookup` | Exercise automatic comments and lookup approval using the test window and simulated network responses. |
| `npm run smoke:setup` | Check first-run choices, saved permission levels, themed companions, an automatic Steam lookup and a failed settings write with simulated services. |
| `npm run art:check` | Check both landscape PNGs for extra metadata. Run `node scripts/clean-art.mjs` to remove it and verify the decoded pixels. |
| `npm run build:win` | Build an unpacked Windows app and NSIS installer under `dist`. |

Run `npm run build:mac` or `npm run build:linux` on the matching platform. The Windows x64 build has been exercised locally. Verify other targets on their native platforms before distribution.

</details>

### Keyboard shortcuts

| Action | Windows and Linux | macOS |
| --- | --- | --- |
| Start a conversation without a folder | Ctrl + N | ⌘ N |
| Open a folder | Ctrl + O | ⌘ O |
| Search the library | Ctrl + K | ⌘ K |
| Toggle the sidebar | Ctrl + B | ⌘ B |
| Open settings | Ctrl + , | ⌘ , |
| Add a line to a message | Shift + Enter | Shift + Return |

<p align="center">
  <img src="./src/renderer/assets/mark.svg" width="36" alt=""><br>
  <a href="https://github.com/Natnael-15">Natnael-15</a> · <a href="./LICENSE">MIT license</a>
</p>

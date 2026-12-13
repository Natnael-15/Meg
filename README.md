<p align="center">
  <img src="./src/renderer/assets/mark.svg" width="52" alt="">
</p>

<h1 align="center">Meg</h1>
<p align="center"><strong>Pick up a project where you left off.</strong></p>

Meg is a desktop assistant for working in a folder of code. Get a tour of an unfamiliar repository, follow an answer back to a line of source, and review a proposed change before it touches disk. When you step away from the project, [Standby](#standby) lets Meg keep you company on your desktop.

![Meg with the Daybreak sample open and a local Qwen model selected](./assets/home.png)

## Try it in a minute

With Node.js 22.14 or newer and npm, run these commands from the repository root.

```sh
npm ci
npm start
```

Choose a companion on the welcome screen or select **Skip setup**. Meg opens **Daybreak**, a small travel journal copied into your local profile. No account or model is needed to explore it.

1. Select **Project brief**. Click a numbered citation to jump to the file and line behind it.
2. In **Search** mode, ask `Where is search implemented?` Open `src/journal.js`. Its search currently treats spaces around a word as part of the query.
3. Select **Edit** and change `query.toLowerCase()` to `query.trim().toLowerCase()`. With a model connected, use **Ask Meg to edit** and describe the change instead.
4. Review the diff. **Apply change** writes the file. **Run tests** shows you the exact test script before starting it. Reopen the diff from **Changes** to undo the edit.
5. Add a decision to **Notes**, start a new chat, and select **Write handoff**. Save the result as Markdown with the download button.

![A local model proposes a one-line change in the Daybreak journal. The original and proposed lines appear in the review pane.](./assets/review.png)

## Standby

Choose **Ember** the fox, **Pip** the bluebird, **Moss** the forest spirit or **Ink** the spider. Each one has its own movements and speech bubble. Click the companion beside the **Standby** switch to change your choice.

<p align="center"><img src="./assets/companion.gif" width="840" alt="Ember, Pip, Moss and Ink with their own speech bubbles"></p>

Turn on **Standby** in the title bar and press **×**. Meg folds up the workspace and walks along the edges of your display. Drag her somewhere comfortable, or flick and release to see her bounce.

- **Click** to open the speech bubble. With a local model connected you can chat there. **Double-click** to return to your project.
- **Right-click** Meg or her tray icon to keep her in place, mute the chime, pass clicks through her, or quit. Use the tray icon to turn click-through off again.
- Click the **Standby** label beside the switch to adjust roaming, sound and window sharing. Meg can roam offline. She respects your system’s reduced-motion setting.

### Let Meg follow a video or game

Connect a local model that understands images in **Settings**. Open **Standby → Window sharing → Choose window** and select a window with a unique title. Close the workspace. Try asking which visible character might suit your play style, or leave the bubble closed and let Meg occasionally comment on what she sees.

Sharing is off by default. When enabled, Meg takes a small snapshot of the selected window shortly after entering standby, then checks every 90 seconds by default. Choose **Only when asked** for manual snapshots, or set an interval of 45 seconds to 3 minutes. Similar frames skip model processing. Local vision can use substantial CPU, GPU and memory. Games in exclusive fullscreen and protected video may be unavailable.

**Want some space?** Meg spaces out comments after two go unanswered. Tap the bell or tell her “let me focus” for 30 minutes without automatic snapshots or comments. You can still ask questions. Tap the bell again to end quiet time early.

The green eye pauses observation entirely. Returning to the workspace, locking the computer or a detected window title change ends sharing. Meg keeps the short companion conversation in memory and does not save snapshots. Images and, in some modes, window titles go to the selected local model. Use a server you trust and avoid sensitive windows.

### Choose when Meg can look things up

Meg remembers the **Online lookups** choice from setup. Change it in **Standby** at any time. Existing users who enabled lookups in 3.1 start with **Ask first**.

| Setting | What leaves the device |
| --- | --- |
| Off | No companion lookup requests. This is the default. |
| Ask first | Meg shows you a proposed public topic and the services she might use. You approve each lookup. |
| Automatic | Meg can send matching game, show and music titles from your current message or shared window title without asking again. General topics still need a direct request and approval. |

Lookups use Steam for games, Apple for shows and music, and Wikipedia for other topics or missing matches. Only the proposed title and catalog identifiers go to those services. A title can still reveal what you’re watching or playing. Follow the source link in the bubble to check a result. Catalogs can miss a title, and local models can make mistakes about gameplay or context.

## Work in your own folder

Select **Open folder**. The project name switches between recent folders. Each has its own conversations and notes.

| Tool | What it does |
| --- | --- |
| Project brief | Finds entry points, nearby imports, tests, scripts and documentation. |
| Search | Ranks filenames and lines locally. Common questions about getting started, recent work or next steps open the corresponding report. |
| Review changes | Reads Git status and recent commits. Flags possible merge conflicts, skipped tests, breakpoints and unfinished work in diff previews. |
| Write handoff | Collects changes, recent commits, tasks, project notes and the last test result into a Markdown summary. |
| Ask | Streams a model response grounded in project excerpts. Click citations to inspect their sources. |
| Edit | Proposes a replacement for one pinned file. Check the diff, then apply or reject it. |

The sidebar search shortcut finds past chats and files. Use the composer’s Search mode for text inside files. The moon and sun control switches between light and dark themes.

<details>
<summary><strong>Night theme and source inspector</strong></summary>

![Meg in the night theme](./assets/night.png)

![A project brief with a citation open in the source inspector](./assets/brief.png)

</details>

## Connect a model

On first use, Meg checks the local model lists for LM Studio and Ollama. To change the selection, open **Settings**, choose a server, select **Find models**, then **Save model**. Choose a chat or instruction model. An 8K or larger context window gives the project material room alongside the conversation.

| Server | What to set up |
| --- | --- |
| LM Studio | Load a chat model and start the server on port 1234. If Meg finds the LM Studio CLI, Settings can start the loopback server for you. |
| Ollama | Run Ollama locally on port 11434 with a chat model installed. |
| Custom | Use a server with OpenAI-compatible chat completions. Enter the base URL, model ID and any required key. Remote servers require HTTPS and a key. |

**Use offline only** disconnects the model and clears its stored key. Project reports, search, manual edits and test runs stay available.

## Know what Meg can access

- **Project files.** The index covers up to 2,000 UTF-8 files, 256 KiB per file and 24 MiB total. It skips generated directories, links, ignored paths and common sensitive filenames. Filename rules cannot detect secrets inside ordinary files. Large or incomplete scans can omit relevant material.
- **Context.** Ask prioritizes up to four pinned files and selects at most six excerpts, roughly 10,000 characters in total. Edit uses one complete file of up to 16,000 characters. Both can include recent conversation turns and project notes. Numbered links help you check an answer against the current file. A model can still be wrong.
- **Network.** Remote model requests need a confirmation for each turn. Review the destination and sources. A local server can itself forward requests, so choose a server you trust. API keys use Electron’s OS-backed storage where available. Otherwise they last only for the session.
- **Writes.** An accepted edit replaces the selected file. Meg checks the original before writing and checks again before undoing. Pending diffs, drafts and undo history live in memory. The engine keeps up to 64 recent proposals per project. Use Git for lasting history.
- **Commands.** Run tests requires a Node.js installation with npm and a `test` script. It runs that project code with your account permissions, including file and network access. Only approve projects you trust. Meg skips pretest and posttest hooks, limits the run to 90 seconds and retains the latest 32,000 output characters. Output stays local unless you choose to send it.
- **Storage.** Meg 3 uses a separate `Meg Studio` profile in the OS application data directory. Chats and notes are local JSON files and can include source text. To remove a project’s stored history, switch to another project and use the trash icon in the project switcher. The project files stay in place.

### Coming from Meg 2

Meg 3 starts fresh. It leaves the earlier profile alone and does not import old chats or launch previous automations, Telegram connections, plugins or MCP servers. The earlier desktop app remains available at the `v2.0.0-beta` tag.

## Development

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite and Electron for local development. |
| `npm run lint` | Check the main process, preload bridge, UI and tests. |
| `npm test` | Run the Vitest suite, including isolated Git fixtures, streamed HTTP responses, renderer behavior and npm subprocess checks. |
| `npm run renderer:build` | Build the renderer into `dist/renderer`. |
| `npm run smoke` | Exercise Electron with an isolated sample profile after building the renderer. |
| `npm run smoke:live` | Exercise the same workflow using a running local chat model. This expects a specific answer and edit on the sample. |
| `npm run smoke:companion` | Check the standby switch, close and restore, bubble, sound and movement controls in an isolated Electron profile. |
| `npm run smoke:companion -- --live` | Ask a local vision model about a test window containing the Daybreak landscape. |
| `npm run smoke:companion -- --lookup` | Exercise automatic comments and lookup approval using the test window and simulated network responses. |
| `npm run smoke:setup` | Check first-run choices, saved permission levels, themed companions, an automatic Steam lookup and a failed settings write with simulated services. |
| `npm run art:check` | Check both landscape PNGs for extra metadata. Run `node scripts/clean-art.mjs` to remove it and verify the decoded pixels. |
| `npm run build:win` | Build an unpacked Windows app and NSIS installer under `dist`. |

Run `npm run build:mac` or `npm run build:linux` on the matching platform. The Windows x64 build has been exercised locally. Verify other targets on their native platforms before distribution.

The React renderer communicates through a [narrow preload bridge](./src/preload/index.js). The Electron main process owns [file access and edit decisions](./src/main/project.js), [project reports](./src/main/brief.js), [model turns](./src/main/turn.js), [test execution](./src/main/check.js) and [session storage](./src/main/profile.js). The companion uses a [separate bridge](./src/preload/companion.js) for [movement](./src/main/roaming.js) and [window observation](./src/main/observer.js).

**Shortcuts** · Ctrl/Cmd + N for a new chat · Ctrl/Cmd + K to search · Ctrl/Cmd + O to open a folder · Ctrl/Cmd + B to toggle the sidebar · Shift + Enter for a new line

[MIT license](./LICENSE) · Natnael-15

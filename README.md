<p align="center">
  <img src="./src/renderer/assets/mark.svg" width="52" alt="">
</p>

<h1 align="center">Meg</h1>
<p align="center"><strong>Pick up a project where you left off.</strong></p>

Meg is a desktop assistant for working in a folder of code. Get a tour of an unfamiliar repository, follow an answer back to a line of source, and review a proposed change before it touches disk.

![Meg with the Daybreak sample open and a local Qwen model selected](./assets/home.png)

## Try it in a minute

With Node.js 22.14 or newer and npm, run these commands from the repository root.

```sh
npm ci
npm start
```

Meg opens **Daybreak**, a small travel journal copied into your local profile. No account or model is needed to explore it.

1. Select **Project brief**. Click a numbered citation to jump to the file and line behind it.
2. In **Search** mode, ask `Where is search implemented?` Open `src/journal.js`. Its search currently treats spaces around a word as part of the query.
3. Select **Edit** and change `query.toLowerCase()` to `query.trim().toLowerCase()`. With a model connected, use **Ask Meg to edit** and describe the change instead.
4. Review the diff. **Apply change** writes the file. **Run tests** shows you the exact test script before starting it. Reopen the diff from **Changes** to undo the edit.
5. Add a decision to **Notes**, start a new chat, and select **Write handoff**. Save the result as Markdown with the download button.

![A local model proposes a one-line change in the Daybreak journal. The original and proposed lines appear in the review pane.](./assets/review.png)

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

Meg 3 starts fresh. It leaves the earlier profile alone and does not import old chats or launch previous automations, Telegram connections, plugins or MCP servers. The earlier desktop app remains available in Git history at `a13ed51`.

## Development

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite and Electron for local development. |
| `npm run lint` | Check the main process, preload bridge, UI and tests. |
| `npm test` | Run the Vitest suite, including isolated Git fixtures, streamed HTTP responses, renderer behavior and npm subprocess checks. |
| `npm run renderer:build` | Build the renderer into `dist/renderer`. |
| `npm run smoke` | Exercise Electron with an isolated sample profile after building the renderer. |
| `npm run smoke:live` | Exercise the same workflow using a running local chat model. This expects a specific answer and edit on the sample. |
| `npm run build:win` | Build an unpacked Windows app and NSIS installer under `dist`. |

Run `npm run build:mac` or `npm run build:linux` on the matching platform. The Windows x64 build has been exercised locally. Verify other targets on their native platforms before distribution.

The React renderer communicates through a [narrow preload bridge](./src/preload/index.js). The Electron main process owns [file access and edit decisions](./src/main/project.js), [project reports](./src/main/brief.js), [model turns](./src/main/turn.js), [test execution](./src/main/check.js) and [session storage](./src/main/profile.js).

**Shortcuts** · Ctrl/Cmd + N for a new chat · Ctrl/Cmd + K to search · Ctrl/Cmd + O to open a folder · Ctrl/Cmd + B to toggle the sidebar · Shift + Enter for a new line

[MIT license](./LICENSE) · Natnael-15

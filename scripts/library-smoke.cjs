// Exercise the real Electron sidebar with a disposable 3.2 profile and two
// fixture projects. No existing folder or model server is used.
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const packaged = process.argv.includes('--packaged');
const button = (view, name) => view.getByRole('button', { name, exact: true });
const click = (view, name) => button(view, name).click();

async function run() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'meg-library-'));
  const home = path.join(root, 'profile');
  const projects = path.join(home, 'projects');
  const json = async (name) => JSON.parse(await fs.readFile(path.join(projects, name + '.json'), 'utf8'));
  const folders = ['Canopy', 'Harbor'];
  const errors = [];
  let app, page;
  const group = (id) => page.locator('.library-group[data-owner="' + id + '"]');
  const selected = (id) => page.locator('.shell[data-owner="' + id + '"]').waitFor();
  const chats = (id) => group(id).locator('.thread > button:first-child');
  const input = () => page.getByLabel('Message Meg', { exact: true });
  const requests = () => app.evaluate(() => global.libraryRequests);
  async function launch(skipIntro = false) {
    app = await electron.launch({
      ...(packaged ? { executablePath: path.resolve('dist/win-unpacked/Meg.exe') } : {}),
      args: [...(packaged ? [] : ['.']), '--user-data-dir=' + home],
      env: { ...process.env, MEG_TEST_HOME: home, MEG_NO_DISCOVERY: '1' },
    });
    page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => errors.push(e.message));
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), home);
    const intro = page.locator('.meg-launch');
    if (!(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches))) {
      await intro.waitFor();
      if (skipIntro) await page.keyboard.press('Escape');
    }
    await intro.waitFor({ state: 'detached' });
    await app.evaluate(
      ({ dialog }, files) => {
        dialog.showOpenDialog = async () => {
          const folder = files.shift();
          if (!folder) throw Error('Unexpected folder picker');
          return { canceled: false, filePaths: [folder] };
        };
        global.libraryRequests = [];
        global.fetch = async (url, options) => {
          if (String(url) !== 'http://127.0.0.1:65123/v1/chat/completions') throw Error('Unexpected endpoint');
          const { messages } = JSON.parse(options.body);
          const n = global.libraryRequests.push(messages);
          return Response.json({ choices: [{ message: { content: 'Fixture answer ' + n } }] });
        };
      },
      folders.map((folder) => path.join(root, folder)),
    );
  }

  async function send(question) {
    const expected = (await requests()).length + 1;
    await input().fill(question);
    await click(page, 'Send message');
    await page
      .locator('.prose')
      .getByText('Fixture answer ' + expected, { exact: true })
      .waitFor();
    await button(page, 'Copy').last().waitFor();
    return (await requests()).at(-1);
  }

  async function openFolder(name) {
    await click(page, 'Open folder');
    const row = page.locator('.library-group').filter({ has: button(page, name) });
    await row.waitFor();
    const id = await row.getAttribute('data-owner');
    await selected(id);
    return id;
  }

  async function option(owner, title, action) {
    await button(group(owner), title).hover();
    await click(group(owner), 'Options for ' + title);
    await click(page.locator('.library-menu'), action);
    const dialog = page.getByRole('dialog', { name: action === 'Delete chat' ? 'Delete chat?' : action, exact: true });
    await dialog.waitFor();
    return dialog;
  }

  async function rename(owner, previous, next) {
    const dialog = await option(owner, previous, 'Rename chat');
    await dialog.getByLabel('Chat title').fill(next);
    await click(dialog, 'Save name');
    await dialog.waitFor({ state: 'detached' });
    await button(group(owner), next).waitFor();
  }

  try {
    await fs.mkdir(projects, { recursive: true });
    for (const name of folders) {
      await fs.mkdir(path.join(root, name));
      await fs.writeFile(path.join(root, name, 'README.md'), name + '_ONLY_TOKEN');
    }
    await fs.writeFile(
      path.join(projects, 'projects.json'),
      JSON.stringify({
        active: 'sample',
        folders: [],
        settings: { endpoint: 'http://127.0.0.1:65123/v1', model: 'fixture' },
      }),
    );
    // Existing persisted chats have no timestamp or owner field.
    await fs.writeFile(
      path.join(projects, 'sample.json'),
      JSON.stringify({
        active: 'existing',
        notes: 'Daybreak_ONLY_TOKEN',
        threads: [
          {
            id: 'existing',
            title: 'Original journal',
            messages: [
              { role: 'user', text: 'From the old profile', mode: 'ask' },
              { role: 'assistant', text: 'Preserved reply' },
            ],
          },
        ],
      }),
    );
    await launch(true);
    await click(page, 'Skip setup');
    await page.locator('dialog.welcome').waitFor({ state: 'detached' });
    await selected('sample');
    await button(group('sample'), 'Original journal').waitFor();
    await page.getByText('Preserved reply', { exact: true }).waitFor();

    const canopy = await openFolder(folders[0]);
    const first = await send('Explain the Canopy entry point');
    assert.match(JSON.stringify(first), /Canopy_ONLY_TOKEN/);
    assert.doesNotMatch(JSON.stringify(first), /Daybreak_ONLY_TOKEN/);
    await click(group(canopy), 'New chat in Canopy');
    await page.locator('.user-message').waitFor({ state: 'detached' });
    await send('Review the branches');
    await chats(canopy).nth(1).waitFor();
    await click(group(canopy), 'Collapse Canopy');
    await group(canopy).locator('.library-children[aria-hidden="true"]').waitFor({ state: 'attached' });
    await click(group(canopy), 'Expand Canopy');
    await chats(canopy).nth(1).waitFor();
    const harbor = await openFolder(folders[1]);
    const second = await send('Explain the Harbor layout');
    assert.match(JSON.stringify(second), /Harbor_ONLY_TOKEN/);
    assert.doesNotMatch(JSON.stringify(second), /Canopy_ONLY_TOKEN/);

    await click(page, 'New chat');
    await selected('general');
    assert.equal(await button(page, 'Pin files').count(), 0);
    const message = 'Plan a weekend in Kyoto';
    const standalone = await send(message);
    assert.deepEqual(
      standalone.filter((m) => m.role !== 'system'),
      [{ role: 'user', content: message }],
    );
    assert.doesNotMatch(JSON.stringify(standalone), /Daybreak|Canopy|Harbor|ONLY_TOKEN|Reference material/);
    const title = await chats('general').first().getAttribute('aria-label');
    assert.match(title, /kyoto/i);
    await rename('general', title, 'Kyoto break');
    await rename(harbor, await chats(harbor).first().getAttribute('aria-label'), 'Harbor map');
    await selected('general');
    const reply = await send('What should I pack?');
    assert.deepEqual(
      reply.filter((m) => m.role !== 'system').map((m) => m.content),
      [message, 'Fixture answer 4', 'What should I pack?'],
    );
    await click(group('sample'), 'Original journal');
    await selected('sample');
    await page.getByText('Preserved reply', { exact: true }).waitFor();
    await click(group('general'), 'Kyoto break');
    await selected('general');
    await page.getByText('Fixture answer 5', { exact: true }).waitFor();

    await app.close();
    app = null;
    await launch();
    await selected('general');
    await page.getByText('Fixture answer 5', { exact: true }).waitFor();
    assert.equal(await chats(canopy).count(), 2);
    await button(group(harbor), 'Harbor map').waitFor();
    const removal = await option('general', 'Kyoto break', 'Delete chat');
    await click(removal, 'Delete chat');
    await chats('general').first().waitFor({ state: 'detached' });
    await chats(canopy).nth(1).click();
    await selected(canopy);
    await page.getByText('Fixture answer 1', { exact: true }).waitFor();
    assert.equal((await json('general')).threads.length, 0);
    assert.equal((await json('sample')).threads[0].title, 'Original journal');
    assert.equal((await json(harbor)).threads[0].title, 'Harbor map');
    assert.equal((await json(canopy)).threads.length, 2);
    await input().fill('Hold this thought');
    await page.keyboard.press('Control+n');
    await selected('general');
    assert.equal(await input().inputValue(), '');
    await page.keyboard.press('Control+k');
    const search = page.getByPlaceholder('Search chats, folders and files');
    await search.fill('Harbor map');
    await search.press('Enter');
    await selected(harbor);
    await page.getByText('Fixture answer 3', { exact: true }).waitFor();
    await chats(canopy).nth(1).click();
    await selected(canopy);
    assert.equal(await input().inputValue(), 'Hold this thought');

    await button(group(canopy), 'Canopy').hover();
    await click(group(canopy), 'Folder options for Canopy');
    await click(page.locator('.library-menu'), 'Forget project');
    await click(page.getByRole('dialog', { name: 'Forget project?' }), 'Forget project');
    await group(canopy).waitFor({ state: 'detached' });
    await selected('general');
    assert.equal(await fs.readFile(path.join(root, 'Canopy', 'README.md'), 'utf8'), 'Canopy_ONLY_TOKEN');
    assert.deepEqual(errors, []);
    console.log('Folder tree, standalone context isolation, chat management, migration and restart passed.');
  } finally {
    await app?.close();
    if (path.dirname(root) === path.resolve(os.tmpdir()) && path.basename(root).startsWith('meg-library-'))
      await fs.rm(root, { recursive: true, force: true, maxRetries: 4 });
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

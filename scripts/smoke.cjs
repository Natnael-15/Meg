// Exercise the shipped renderer in Electron with an isolated copy of the sample.
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
async function run() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'meg-smoke-'));
  const live = process.argv.includes('--live');
  const capture = process.argv.includes('--screenshots');
  const packaged = process.argv.includes('--packaged');
  const launch = packaged
    ? { executablePath: path.resolve('dist/win-unpacked/Meg.exe'), args: ['--user-data-dir=' + profile] }
    : { args: ['.'] };
  const app = await electron.launch({
    ...launch,
    env: { ...process.env, MEG_TEST_HOME: profile, MEG_NO_DISCOVERY: live ? '' : '1' },
  });
  try {
    const page = await app.firstWindow();
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), profile);
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => console.error(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error(msg.text());
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const click = (name) => button(name).click();
    const snap = async (name) => {
      if (!capture) return;
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(330);
      const output = live && ['home', 'review', 'brief', 'night'].includes(name) ? 'assets' : 'dist/screenshots';
      await page.screenshot({ path: path.join(output, name + '.png') });
    };
    await click('Skip setup');
    await page.locator('dialog.welcome').waitFor({ state: 'detached' });
    await page.locator('.shell[data-owner="sample"]').waitFor();
    const connected = await page.getByText('Local model', { exact: true }).count();
    if (connected && !live) {
      await click('Settings');
      await click('Use offline only');
    }
    await snap(live ? 'home' : 'offline');
    await click('Use dark theme');
    await page.mouse.move(10, 10);
    await snap('night');
    await click('Use light theme');
    await page.mouse.move(10, 10);
    await click('Project brief');
    await page.locator('.citation').first().waitFor();
    await page.locator('.citation').first().click();
    await page.locator('mark').waitFor();
    await snap('brief');
    await click('Close panel');
    await click('New chat in Daybreak');
    await click('Files');
    await click('Pin src/journal.js');
    await click('Close panel');
    const input = page.getByLabel('Message Meg', { exact: true });
    await input.fill(
      live ? 'Which key does Daybreak use for storage? Answer in one sentence.' : 'Where is search implemented?',
    );
    await click('Send message');
    await button('Copy').waitFor({ timeout: 180000 });
    console.log('Answer:', await page.locator('.prose').innerText());
    if (live) {
      assert.match(await page.locator('.prose').innerText(), /daybreak.entries/i);
      await click('Ask');
      await click('Edit');
      await input.fill('Trim whitespace around the search term in searchEntries.');
      await click('Send message');
      await button('Apply change').waitFor({ timeout: 200000 });
    } else {
      await click('Files');
      await click('src/journal.js');
      await click('Edit');
      const editor = page.getByLabel('File contents');
      await editor.fill((await editor.inputValue()).replace('query.toLowerCase()', 'query.trim().toLowerCase()'));
      await page.keyboard.press('Escape');
      await click('Files');
      await page.locator('.file-row button[title="src/journal.js"]').click();
      assert.match(await editor.inputValue(), /trim\(\)/);
      await click('Review edit');
    }
    const sampleFile = path.join(profile, 'projects/Daybreak/src/journal.js');
    const original = await fs.readFile(sampleFile, 'utf8');
    await snap(live ? 'review' : 'manual');
    assert.match(await page.locator('.patch').innerText(), /trim\(\)/);
    await click('Apply change');
    await button('Undo').waitFor();
    assert.match(await fs.readFile(sampleFile, 'utf8'), /trim\(\)/);
    await click('Close panel');
    await click('Changes');
    await page.locator('.review-log button').first().click();
    // The project resolves its root before requesting approval. Windows
    // can spell the temp directory differently in the process environment.
    const daybreak = await fs.realpath(path.join(profile, 'projects', 'Daybreak'));
    await app.evaluate(({ dialog }, expected) => {
      dialog.showMessageBox = async (_win, opts) => {
        const [root, script] = opts.detail.split('\n\n');
        if (script !== 'node --test tests/journal.test.js') throw Error('Unexpected test approval');
        if (root !== expected) throw Error('Unexpected project');
        return { response: 1 };
      };
    }, daybreak);
    await click('Run tests');
    const result = page.locator('.test-card .green, .test-card .red');
    await result.waitFor({ timeout: 30000 });
    assert.equal(await result.getAttribute('class'), 'green', await page.locator('.test-card').innerText());
    await click('Undo');
    await page.getByText('Undone', { exact: true }).first().waitFor();
    assert.equal(await fs.readFile(sampleFile, 'utf8'), original);
    await click('Close panel');
    await click('Settings');
    await snap('settings');
    await click('Close dialog');
    await click('New chat');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(840, 590));
    await snap('narrow');
    console.log('Desktop flow passed.');
  } finally {
    await app.close();
    await fs.rm(profile, { force: true, recursive: true, maxRetries: 4 });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

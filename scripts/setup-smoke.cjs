// Exercise a fresh install, saved consent, scoped lookups and a failed write
// in a temporary profile. The model and catalog replies are local fixtures.
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const packaged = process.argv.includes('--packaged');
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function main() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'meg-setup-'));
  const file = path.join(root, 'projects', 'projects.json');
  const stored = async () => JSON.parse(await fs.readFile(file, 'utf8'));
  const settings = async () => (await stored()).standby;
  const failures = [];
  let app;
  async function start() {
    app = await electron.launch({
      ...(packaged ? { executablePath: path.resolve('dist/win-unpacked/Meg.exe') } : {}),
      args: [...(packaged ? [] : ['.']), '--user-data-dir=' + root],
      env: { ...process.env, MEG_TEST_HOME: root, MEG_NO_DISCOVERY: '1' },
    });
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), root);
    const p = await app.firstWindow();
    p.setDefaultTimeout(6500);
    p.on('pageerror', (e) => failures.push(e.message));
    await p.locator('.shell[data-owner="sample"]').waitFor();
    return p;
  }
  try {
    let p = await start();
    const dialog = p.getByRole('dialog', { name: 'Meet Meg' });
    await dialog.waitFor();
    const win = await app.browserWindow(p);
    await win.evaluate((w) => w.setSize(820, 560));
    assert.equal(await button(dialog, 'Off').getAttribute('aria-pressed'), 'true');
    for (const [name, kind] of [
      ['Pip', 'bird'],
      ['Ember', 'fox'],
      ['Ink', 'spider'],
      ['Moss', 'sprout'],
    ]) {
      await button(dialog, name).click();
      await dialog.locator('.companion-stage[data-kind="' + kind + '"] .speech').waitFor();
    }
    await button(dialog, 'Automatic').click();
    await dialog.getByRole('switch', { name: 'Standby' }).click();
    assert.equal((await settings())?.lookup, undefined);
    await p.waitForTimeout(320);
    const overflow = await p.locator('.companion-options').evaluate((el) => el.scrollHeight - el.clientHeight);
    assert.ok(overflow < 3, 'Overflow on small displays: ' + overflow);
    await button(dialog, 'Get started').click();
    await dialog.waitFor({ state: 'hidden' });
    const prefs = await settings();
    assert.equal(prefs.kind, 'sprout');
    assert.equal(prefs.lookup, 'auto');
    assert.equal(prefs.enabled, true);
    await button(p, 'Use dark theme').click();
    await app.close();
    app = null;
    const initial = await stored();
    initial.settings = { model: 'fixture', endpoint: 'http://127.0.0.1:1234/v1' };
    await fs.writeFile(file, JSON.stringify(initial));
    p = await start();
    assert.equal(await p.getByRole('dialog').count(), 0);
    await app.evaluate(() => {
      global.calls = [];
      global.fetch = async (input, options) => {
        const url = new URL(input);
        global.calls.push([url.hostname, url.searchParams.get('term') || url.searchParams.get('appids')]);
        if (url.hostname === 'store.steampowered.com') {
          if (url.pathname.endsWith('storesearch/'))
            return Response.json({ items: [{ id: 17, type: 'app', name: 'Stardew Valley' }] });
          return Response.json({
            17: {
              success: true,
              data: {
                type: 'game',
                steam_appid: 17,
                name: 'Stardew Valley',
                short_description: 'Build a farm with friends.',
              },
            },
          });
        }
        if (url.hostname !== '127.0.0.1') throw Error('Unexpected provider');
        const request = JSON.parse(options.body);
        const data = JSON.parse(request.messages[1].content);
        const reply = data.excerpt
          ? { text: 'Fancy trying a co-op farm?' }
          : { text: 'How about the farm?', kind: 'game', topic: 'Stardew Valley' };
        return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
      };
    });
    const opened = app.waitForEvent('window', { timeout: 10000 });
    await button(p, 'Close Meg').click();
    const pet = await opened;
    pet.setDefaultTimeout(6500);
    pet.on('pageerror', (e) => failures.push(e.message));
    await pet.locator('html[data-theme="night"] .companion-stage[data-kind="sprout"] .speech').waitFor();
    const send = async (q) => {
      await pet.getByRole('textbox').fill(q);
      await button(pet, 'Send').click();
    };
    await send('Look up Stardew Valley. Can I play with friends?');
    await pet.getByText('Stardew Valley · Steam').waitFor();
    assert.deepEqual(await app.evaluate(() => global.calls), [
      ['127.0.0.1', null],
      ['store.steampowered.com', 'Stardew Valley'],
      ['store.steampowered.com', '17'],
      ['127.0.0.1', null],
    ]);
    await send('Keep this local. How about Stardew Valley?');
    await pet.getByText('How about the farm?').waitFor();
    assert.equal(await app.evaluate(() => global.calls.length), 5);
    await button(pet, 'Open Meg').click();
    await p.waitForTimeout(460);
    await button(p, 'Companion settings').click();
    await button(p, 'Off').click();
    await p.locator('.levels button[aria-pressed=true]').filter({ hasText: 'Off' }).waitFor();
    await fs.rename(file, file + '.saved');
    await fs.mkdir(file);
    await button(p, 'Automatic').click();
    await p.getByRole('alert').waitFor();
    await fs.rmdir(file);
    await fs.rename(file + '.saved', file);
    await button(p, 'Ink').click();
    await p.locator('.cast [aria-label="Ink"][aria-pressed=true]').waitFor();
    assert.equal((await settings()).lookup, 'off');
    assert.deepEqual(failures, []);
    console.log('Setup, restart, themed companion, local override, automatic Steam and failed permission save passed.');
  } finally {
    await app?.close();
    if (path.dirname(root) === path.resolve(os.tmpdir()) && path.basename(root).startsWith('meg-setup-'))
      await fs.rm(root, { recursive: true, force: true, maxRetries: 4 });
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

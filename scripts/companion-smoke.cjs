// Only select a purpose-built fixture window. Never record the desktop.
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const live = process.argv.includes('--live');
const lookup = process.argv.includes('--lookup');
if (lookup && live) throw Error('Choose the simulated lookup or the live model check.');
const packaged = process.argv.includes('--packaged');
const shots = process.argv.includes('--screenshots');
async function main() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'meg-buddy-'));
  if (lookup) {
    await fs.mkdir(path.join(root, 'projects'));
    await fs.writeFile(
      path.join(root, 'projects', 'projects.json'),
      JSON.stringify({
        folders: [],
        active: 'sample',
        settings: { model: 'fixture', endpoint: 'http://127.0.0.1:1234/v1' },
        standby: { period: 45, lookup: true },
      }),
    );
  }
  const launch = packaged
    ? { executablePath: path.resolve('dist/win-unpacked/Meg.exe'), args: ['--user-data-dir=' + root] }
    : { args: ['.'] };
  const app = await electron.launch({
    ...launch,
    env: { ...process.env, MEG_TEST_HOME: root, MEG_NO_DISCOVERY: live ? '' : '1' },
  });
  const errors = [];
  const inspect = (p) => {
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    p.setDefaultTimeout(9000);
  };
  const snap = async (p, name) => {
    if (!shots) return;
    await p.waitForTimeout(500);
    await p.screenshot({ path: 'dist/screenshots/' + name + '.png', omitBackground: true });
  };
  try {
    const page = await app.firstWindow();
    inspect(page);
    assert.equal(await app.evaluate(({ app }) => app.getPath('userData')), root);
    const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
    await page.locator('dialog.welcome').waitFor();
    await snap(page, 'welcome');
    await click(page, 'Skip setup');
    await page.locator('dialog.welcome').waitFor({ state: 'detached' });
    await page.locator('.shell[data-owner="sample"]').waitFor();
    await page.getByRole('switch', { name: 'Standby' }).click();
    await click(page, 'Companion settings');
    const modal = page.getByRole('dialog');
    await modal.waitFor();
    await page.mouse.move(15, 40);
    await snap(page, 'companion-settings');
    if (live || lookup) {
      const title = 'Daybreak mountain view ' + Date.now();
      await app.evaluate(
        async ({ BrowserWindow }, [image, title]) => {
          const target = new BrowserWindow({ width: 900, height: 620, title, webPreferences: { sandbox: true } });
          target.on('page-title-updated', (e) => e.preventDefault());
          await target.loadFile(image);
          target.setTitle(title);
        },
        [path.resolve('src/renderer/assets/daybreak.png'), title],
      );
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.getTitle() === 'Meg')
          .focus(),
      );
      await click(page, 'Window sharing Off');
      await click(page, 'Choose window');
      const item = page.locator('.choice-list button').filter({ hasText: title });
      await item.click();
      await page.locator('.selection').filter({ hasText: title }).waitFor();
      if (live) await page.locator('.cadence select').selectOption('0');
      if (lookup) {
        // Exercise native window capture and automatic comments. Replace both
        // network destinations in the isolated test process before closing Meg.
        await app.evaluate(({ powerMonitor }) => {
          powerMonitor.getSystemIdleTime = () => 0;
          global.requests = [];
          global.fetch = async (input, options) => {
            const url = new URL(input);
            const image = options.body?.includes('data:image/jpeg;base64,') || false;
            global.requests.push({ host: url.hostname, topic: url.searchParams.get('titles'), image });
            if (url.hostname === 'en.wikipedia.org')
              return Response.json({ query: { pages: [{ ns: 0, extract: 'The Sun is a star.' }] } });
            const result = image
              ? { text: 'Sunrise above the peaks.', topic: 'Sun' }
              : { text: 'An orange star above the mountains.', topic: '' };
            return Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] });
          };
        });
      }
      await page.waitForTimeout(150);
    }
    await click(page, 'Done');
    await page.waitForTimeout(330);
    const next = app.waitForEvent('window', { timeout: 12000 });
    await click(page, 'Close Meg');
    const pet = await next;
    inspect(pet);
    await pet.locator('.creature').waitFor();
    await pet.waitForTimeout(1380);
    const mainWin = await app.browserWindow(page);
    assert.equal(await mainWin.evaluate((w) => w.isVisible()), false);
    const companion = await app.browserWindow(pet);
    assert.equal(await companion.evaluate((w) => w.isAlwaysOnTop()), true);
    if (lookup) {
      const accept = pet.getByRole('button', { name: 'Look up', exact: true });
      await accept.waitFor({ timeout: 22000 });
      await pet.getByText('Sun', { exact: true }).waitFor();
      const local = { host: '127.0.0.1', topic: null, image: true };
      const requests = () => app.evaluate(() => global.requests);
      assert.deepEqual(await requests(), [local]);
      await accept.click();
      await pet.getByText('An orange star above the mountains.').waitFor();
      assert.deepEqual(await requests(), [
        local,
        { host: 'en.wikipedia.org', topic: 'Sun', image: false },
        { ...local, image: false },
      ]);
    }
    if (!(await pet.locator('.speech').count())) await click(pet, 'Meg companion');
    await pet.locator('.speech').waitFor();
    await snap(pet, 'bubble');
    if (live) {
      await pet.getByRole('textbox').fill('What color is the sun in the landscape?');
      await click(pet, 'Send');
      await pet.locator('.remark .working').waitFor();
      await pet.locator('.remark .working').waitFor({ state: 'hidden', timeout: 60000 });
      const answer = await pet.locator('.remark').innerText();
      console.log('Scene reply:', answer);
      await snap(pet, 'scene');
      assert.match(answer, /orange|vermilion|red|amber/i);
      await click(pet, 'Pause observation');
      await pet.getByRole('button', { name: 'Resume observation' }).waitFor();
      await click(pet, 'Resume observation');
    }
    await click(pet, 'Stay put');
    await click(pet, 'Mute chime');
    await click(pet, 'Dismiss');
    await pet.waitForTimeout(1500);
    await snap(pet, 'asleep');
    // A parked companion should stop repainting after settling into sleep.
    const shell = pet.locator('.creature [data-shell]');
    const asleep = await shell.getAttribute('transform');
    assert.ok(asleep);
    await pet.waitForTimeout(450);
    assert.equal(await shell.getAttribute('transform'), asleep);
    await click(pet, 'Meg companion');
    await click(pet, 'Wake');
    await pet.waitForFunction(
      (pose) => document.querySelector('.creature [data-shell]').getAttribute('transform') !== pose,
      asleep,
    );
    await click(pet, 'Open Meg');
    await page.waitForTimeout(800);
    assert.equal(await mainWin.evaluate((w) => w.isVisible()), true);
    await page.getByRole('switch', { name: 'Standby' }).click();
    await page.waitForTimeout(350);
    assert.equal(await page.getByRole('switch', { name: 'Standby' }).getAttribute('aria-checked'), 'false');
    assert.deepEqual(errors, []);
    console.log('Companion lifecycle passed');
  } finally {
    if (errors.length) console.error(errors);
    await app.close();
    if (path.dirname(root) === path.resolve(os.tmpdir()) && path.basename(root).startsWith('meg-buddy-'))
      await fs.rm(root, { recursive: true, force: true, maxRetries: 4 });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

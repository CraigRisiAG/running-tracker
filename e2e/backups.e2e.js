const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { openApp, keepCoverage, stored, message, tab, appData, storageKey } = require('./harness');

async function addRunner(page, name) {
  await tab(page, 'runners');
  await page.fill('#profile-name', name);
  await page.click('#profile-submit');
}

const backedUpNames = directory => fs.readdirSync(directory)
  .flatMap(file => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8')).profiles.map(profile => profile.name));

async function until(check) {
  for (let attempt = 0; attempt < 100 && !check(); attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(check());
}

test('changes are backed up to disk and can be restored after browser data is lost', async t => {
  const { page, backupDirectory } = await openApp(t);
  await addRunner(page, 'Cara');
  await until(() => backedUpNames(backupDirectory).includes('Cara'));

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.click('#open-restore');
  await page.locator('#restore-backup:not([disabled])').waitFor();
  assert.match(await page.locator('#backup-list').innerText(), /1 runner, 0 workouts, 0 races/);
  await keepCoverage(page);
  await Promise.all([page.waitForEvent('load'), page.click('#restore-backup')]);
  assert.deepEqual((await stored(page)).profiles.map(profile => profile.name), ['Cara']);
});

test('a copy can be downloaded, and only a valid file is restored', async t => {
  const { page, dialogs } = await openApp(t, { data: appData() });
  await tab(page, 'settings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download-backup')]);
  const copy = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
  assert.deepEqual(copy.profiles.map(profile => profile.name), ['Ann', 'Ben']);

  const restore = content => page.setInputFiles('#restore-file', { name: 'copy.json', mimeType: 'application/json', buffer: Buffer.from(content) });
  for (const invalid of ['not json', '{"profiles":"none"}']) {
    await page.evaluate(() => { document.querySelector('#message').textContent = ''; });
    await restore(invalid);
    await page.getByText('That file is not a valid Strideboard backup.').waitFor();
  }

  const replacement = JSON.stringify({ profiles: [{ id: 'd', name: 'Dee' }], workouts: [], races: [] });
  dialogs.answers.push(false);
  await restore(replacement);
  await until(() => dialogs.messages.length === 1);
  assert.equal((await stored(page)).profiles.length, 2);

  await keepCoverage(page);
  await page.reload();
  await tab(page, 'settings');
  await keepCoverage(page);
  await Promise.all([page.waitForEvent('load'), restore(replacement)]);
  assert.deepEqual((await stored(page)).profiles.map(profile => profile.name), ['Dee']);
});

test('an out-of-date tab does not overwrite newer changes', async t => {
  const { page, newPage } = await openApp(t, { data: appData() });
  const other = await newPage();
  // Suppress the storage event so the first tab stays stale until it tries to save.
  // It has to be registered before the app's own listener, hence the init script and reload.
  await page.addInitScript(() => window.addEventListener('storage', event => event.stopImmediatePropagation()));
  await page.reload();
  await addRunner(other, 'From other tab');
  // Chromium shares storage between tabs asynchronously, much faster than a person can switch tabs.
  await page.waitForFunction(key => localStorage.getItem(key).includes('From other tab'), storageKey);
  await addRunner(page, 'From stale tab');

  assert.match(await message(page), /changed in another tab/);
  assert.deepEqual((await stored(page)).profiles.map(profile => profile.name), ['Ann', 'Ben', 'From other tab']);
});

test('unreadable saved data is reported and left untouched', async t => {
  const { page } = await openApp(t);
  await page.evaluate(key => localStorage.setItem(key, '{broken'), storageKey);
  await page.reload();
  assert.match(await message(page), /Could not load saved data/);
  await addRunner(page, 'Eve');
  assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), '{broken');
});

test('a failed backup is flagged without losing the change', async t => {
  const { page } = await openApp(t);
  await page.route('**/api/backups', route => route.fulfill({ status: 500, body: 'disk full' }));
  await addRunner(page, 'Finn');
  await page.locator('#backup-warning').waitFor();
  assert.equal((await stored(page)).profiles.length, 1);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp, stored, tab, workout, appData } = require('./harness');

async function addNote(page, runner, text) {
  await page.selectOption('#journal-form [name=profileId]', runner);
  await page.fill('#journal-form [name=text]', text);
  await page.click('#journal-submit');
}

test('notes persist, show the day\'s run as plain text, and can be found', async t => {
  const { page } = await openApp(t, { data: appData({ workouts: [workout({ actualDistance: 8, actualMinutes: 48 })] }) });
  await tab(page, 'journal');
  assert.equal(await page.inputValue('#journal-form [name=date]'), '2026-06-15');
  await addNote(page, 'ann', 'Felt strong.\n<b>Windy</b>');
  await addNote(page, 'ben', 'Sore calf');
  await page.reload();
  await tab(page, 'journal');

  const notes = page.locator('.journal-entry');
  assert.equal(await notes.count(), 2);
  assert.match(await notes.nth(1).innerText(), /Easy run \(8 km, 48 min\)[\s\S]*<b>Windy<\/b>/);
  await page.fill('#journal-search', 'calf');
  assert.equal(await notes.count(), 1);
  await page.fill('#journal-search', 'nothing like this');
  assert.equal(await page.locator('#journal-list').innerText(), 'No notes match.');
  await page.fill('#journal-search', '');
  await page.selectOption('#journal-filter', 'ann');
  assert.equal(await notes.count(), 1);
});

test('notes can be edited and deleted, and go when their runner is deleted', async t => {
  const { page, dialogs } = await openApp(t, { data: appData() });
  await tab(page, 'journal');
  await addNote(page, 'ann', 'First');
  await page.getByRole('button', { name: /^Edit note for Ann/ }).click();
  await page.fill('#journal-form [name=text]', 'Second');
  await page.click('#journal-submit');
  assert.deepEqual((await stored(page)).journal.map(note => note.text), ['Second']);

  dialogs.answers.push(false);
  await page.getByRole('button', { name: /^Delete note for Ann/ }).click();
  assert.equal((await stored(page)).journal.length, 1);
  await page.getByRole('button', { name: /^Delete note for Ann/ }).click();
  assert.equal((await stored(page)).journal.length, 0);

  await addNote(page, 'ben', 'Ben only');
  await tab(page, 'runners');
  await page.getByRole('button', { name: 'Delete Ben' }).click();
  assert.deepEqual((await stored(page)).journal, []);
});

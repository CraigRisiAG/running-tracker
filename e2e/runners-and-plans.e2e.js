const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp, stored, message, tab, workout, appData } = require('./harness');

test('runners and their measurements can be added, edited and deleted', async t => {
  const { page } = await openApp(t);
  await tab(page, 'runners');
  await page.fill('#profile-name', 'Gail');
  await page.fill('#profile-form [name=email]', 'gail@example.com');
  await page.click('#profile-submit');
  assert.equal(await page.getByRole('link', { name: 'gail@example.com' }).getAttribute('href'), 'mailto:gail%40example.com');

  await page.click('[data-action="edit-profile"]');
  await page.fill('#profile-name', 'Gail R');
  await page.click('#profile-submit');
  assert.equal(await message(page), 'Gail R updated.');

  await page.click('#measurement-submit');
  assert.equal(await message(page), 'Enter at least one measurement.');
  await page.fill('#measurement-form [name=weight]', '62');
  await page.click('#measurement-submit');
  await page.click('[data-action="edit-measurement"]');
  await page.fill('#measurement-form [name=weight]', '61');
  await page.click('#measurement-submit');
  assert.match(await page.locator('#measurement-history').innerText(), /Weight 61 kg/);
  await page.click('[data-action="delete-measurement"]');
  assert.deepEqual((await stored(page)).profiles[0].measurements, []);

  await page.getByRole('button', { name: 'Delete Gail R' }).click();
  assert.deepEqual((await stored(page)).profiles, []);
});

test('a training plan uses preferred days, skips race days and can be removed', async t => {
  const { page, dialogs } = await openApp(t, {
    data: appData({ races: [{ id: 'r', profileIds: ['ann'], name: 'Fun run', date: '2026-09-01', distance: 5 }] })
  });
  await tab(page, 'training-guide');
  const importButton = page.locator('#import-training-plan');
  assert.equal(await importButton.isDisabled(), true);

  await page.selectOption('#plan-profile-select', 'ann');
  const hint = await page.locator('#plan-weekdays-hint').innerText();
  const days = [2, 4, 6, 0, 1].slice(0, Number(hint.match(/exactly (\d+)/)[1]));
  for (const day of days) await page.check(`#plan-weekdays input[value="${day}"]`);
  await page.fill('#plan-race-date', '2026-06-20');
  assert.match(await page.locator('#training-plan-preview').innerText(), /far enough away/);
  await page.fill('#plan-race-date', '2026-10-18');
  await page.fill('#plan-goal-time', '1:00:00');
  assert.match(await page.locator('#training-plan-preview').innerText(), /Goal race pace: 6:00 \/km/);
  await importButton.click();

  const imported = (await stored(page)).workouts;
  assert.ok(imported.length > 0);
  assert.ok(imported.every(item => days.includes(new Date(`${item.date}T12:00:00Z`).getUTCDay())));
  assert.ok(!imported.some(item => item.date === '2026-09-01'));
  assert.equal((await stored(page)).races.length, 2);

  await tab(page, 'training-guide');
  dialogs.answers.push(false);
  await page.getByRole('button', { name: /^Delete all sessions for Ann/ }).click();
  assert.equal((await stored(page)).workouts.length, imported.length);
  await page.getByRole('button', { name: /^Delete all sessions for Ann/ }).click();
  assert.deepEqual((await stored(page)).workouts, []);
  assert.equal((await stored(page)).races.length, 2);
});

test('removing upcoming sessions keeps past and logged ones', async t => {
  const session = (id, date, changes) => workout({ id, date, seriesId: 's', scheduleGroupId: 's', ...changes });
  const { page } = await openApp(t, {
    data: appData({ workouts: [session('past', '2026-06-08'), session('logged', '2026-06-22', { actualDistance: 5 }), session('next', '2026-06-29')] })
  });
  await tab(page, 'runners');
  await page.getByRole('button', { name: /^Remove upcoming sessions/ }).click();
  assert.deepEqual((await stored(page)).workouts.map(item => item.id), ['past', 'logged']);
});

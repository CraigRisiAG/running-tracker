const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp, stored, message, workout, appData } = require('./harness');

const event = (page, name) => page.getByRole('button', { name: `Edit training ${name}` });
const addWorkout = async (page, { name, date, distance }) => {
  await page.selectOption('#workout-form [name=profileId]', 'ann');
  await page.fill('#workout-form [name=name]', name);
  await page.fill('#workout-form [name=date]', date);
  await page.fill('#workout-form [name=plannedDistance]', distance);
  await page.click('#workout-submit');
};

test('a planned workout can be added, logged and deleted', async t => {
  const { page, dialogs } = await openApp(t, { data: appData() });
  await addWorkout(page, { name: 'Tempo', date: '2026-06-18', distance: '10' });
  assert.match(await event(page, 'Tempo').innerText(), /UPCOMING[\s\S]*Plan 10 km/);

  await event(page, 'Tempo').click();
  await page.fill('#workout-form [name=actualDistance]', '9.5');
  await page.fill('#workout-form [name=actualMinutes]', '55');
  await page.click('#workout-submit');
  assert.match(await event(page, 'Tempo').innerText(), /ACTUAL LOGGED[\s\S]*Actual 9\.5 km · 55 min/);

  dialogs.answers.push(false);
  await page.getByRole('button', { name: 'Delete training Tempo' }).click();
  assert.equal((await stored(page)).workouts.length, 1);
  await page.getByRole('button', { name: 'Delete training Tempo' }).click();
  assert.equal((await stored(page)).workouts.length, 0);
});

test('a past workout with nothing logged is marked missed, and the runner filter hides others', async t => {
  const { page } = await openApp(t, {
    data: appData({ workouts: [workout({ date: '2026-06-10' }), workout({ id: 'w2', profileId: 'ben', name: 'Hills' })] })
  });
  assert.match(await event(page, 'Easy run').innerText(), /MISSED/);
  await page.selectOption('#profile-filter', 'ben');
  assert.equal(await event(page, 'Easy run').count(), 0);
  await page.click('[data-action="add-workout"]');
  assert.equal(await page.inputValue('#workout-form [name=profileId]'), 'ben');
});

test('a repeating workout can be edited and deleted by occurrence scope', async t => {
  const { page } = await openApp(t, { data: appData() });
  await page.check('#workout-form [name=repeat]');
  await page.selectOption('#workout-form [name=repeatFrequency]', 'weekdays');
  await page.check('#weekday-picker input[value="2"]');
  await page.fill('#workout-form [name=repeatEndDate]', '2026-06-30');
  await addWorkout(page, { name: 'Club night', date: '2026-06-16', distance: '6' });
  const dates = async () => (await stored(page)).workouts.map(item => `${item.date} ${item.plannedDistance}`);
  assert.deepEqual(await dates(), ['2026-06-16 6', '2026-06-23 6', '2026-06-30 6']);

  await event(page, 'Club night').nth(1).click();
  await page.click('#series-dialog [data-scope="future"]');
  await page.fill('#workout-form [name=plannedDistance]', '7');
  await page.click('#workout-submit');
  assert.deepEqual(await dates(), ['2026-06-16 6', '2026-06-23 7', '2026-06-30 7']);

  await page.getByRole('button', { name: 'Delete training Club night' }).first().click();
  await page.click('#series-dialog [data-scope="one"]');
  assert.deepEqual(await dates(), ['2026-06-23 7', '2026-06-30 7']);
});

test('a race takes several runners and their finish times', async t => {
  const { page } = await openApp(t, { data: appData() });
  await page.click('[data-action="add-race"]');
  await page.click('#race-submit');
  await page.fill('#race-form [name=name]', 'City 10K');
  await page.fill('#race-form [name=distance]', '10');
  await page.click('#race-submit');
  assert.equal(await message(page), 'Select at least one runner for the race.');

  await page.getByRole('checkbox', { name: 'Ann' }).check();
  await page.getByRole('checkbox', { name: 'Ben' }).check();
  await page.click('#race-submit');
  const race = page.getByRole('button', { name: 'Edit race City 10K' });
  assert.match(await race.innerText(), /10 km · Ann, Ben/);

  await race.click();
  await page.getByLabel('Finish time for Ann').fill('50 minutes');
  await page.click('#race-submit');
  assert.match(await message(page), /hours:minutes:seconds/);
  await page.getByLabel('Finish time for Ann').fill('0:50:00');
  await page.click('#race-submit');
  assert.deepEqual((await stored(page)).races[0].finishTimes, { ann: 3000 });

  await page.getByRole('button', { name: 'Delete race City 10K' }).click();
  assert.deepEqual((await stored(page)).races, []);
});

test('Today follows the real date in a tab left open overnight', async t => {
  const { page } = await openApp(t, { data: appData() });
  const selected = () => page.locator('#selected-date-label').innerText();
  await page.getByRole('button', { name: 'Next month' }).click();
  assert.equal(await page.locator('#calendar-month-label').innerText(), 'July 2026');

  await page.clock.setFixedTime(new Date('2026-06-17T08:00:00Z'));
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  assert.equal(await selected(), 'Wednesday, June 17, 2026');
  assert.equal(await page.locator('.calendar-day.today .day-select').getAttribute('data-date'), '2026-06-17');
});

test('a GPX activity is imported as a logged workout', async t => {
  const { page } = await openApp(t, { data: appData() });
  const importFile = async (name, content) => {
    await page.selectOption('#import-form [name=profileId]', 'ann');
    await page.setInputFiles('#import-form [name=file]', { name, mimeType: 'application/gpx+xml', buffer: Buffer.from(content) });
    await page.click('#import-form button[type=submit]');
  };
  await importFile('notes.gpx', '<html></html>');
  await page.getByText('This is not a valid GPX file.').waitFor();

  await importFile('run.gpx', `<gpx><trk><name>Park loop</name><trkseg>
    <trkpt lat="0" lon="0"><time>2026-06-14T06:00:00Z</time></trkpt>
    <trkpt lat="0" lon="0.01"><time>2026-06-14T06:06:00Z</time></trkpt>
  </trkseg></trk></gpx>`);
  await page.getByText('Activity imported.').waitFor();
  const [imported] = (await stored(page)).workouts;
  assert.deepEqual([imported.name, imported.date, imported.actualDistance, imported.actualMinutes], ['Park loop', '2026-06-14', 1.11, 6]);
});

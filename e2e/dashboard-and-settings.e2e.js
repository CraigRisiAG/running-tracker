const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp, stored, message, tab, workout, appData } = require('./harness');

test('the dashboard compares planned and actual training and records race bests', async t => {
  const { page } = await openApp(t, {
    data: appData({
      workouts: [
        workout({ id: 'done', date: '2026-06-10', actualDistance: 8, actualMinutes: 44 }),
        workout({ id: 'missed', date: '2026-06-11' })
      ],
      races: [{ id: 'r', profileIds: ['ann'], name: 'Spring 10K', date: '2026-05-01', distance: 10, finishTimes: { ann: 3000 } }]
    })
  });
  await tab(page, 'dashboard');
  const metrics = page.locator('#comparison-metrics');
  assert.match(await metrics.innerText(), /8 km run of 16 km planned/);
  assert.match(await metrics.innerText(), /1 of 2 planned sessions logged/);
  assert.equal(await page.locator('#metric-training-pace').innerText(), '5:30 /km');
  assert.match(await page.locator('#race-best-times').innerText(), /10 km · 0:50:00/);
  assert.match(await page.locator('#comparison-runners').innerText(), /Ann[\s\S]*Ben/);

  await page.selectOption('#dashboard-profile-filter', 'ann');
  assert.equal(await page.locator('#comparison-runners').innerText(), '');
  assert.match(await page.locator('#coaching-tips').innerText(), /Last seven days: 1 logged workout/);
});

test('switching to miles converts what is shown but not what is stored', async t => {
  const { page } = await openApp(t, { data: appData({ workouts: [workout()] }) });
  await tab(page, 'settings');
  await page.selectOption('#settings-form [name=distanceUnit]', 'mi');
  await page.selectOption('#settings-form [name=measurementSystem]', 'imperial');
  await page.click('#settings-form button[type=submit]');
  assert.equal(await message(page), 'Settings saved.');

  await tab(page, 'calendar');
  const event = page.getByRole('button', { name: 'Edit training Easy run' });
  assert.match(await event.innerText(), /Plan 4\.97 mi/);
  await event.click();
  await page.click('#workout-submit');
  assert.equal((await stored(page)).workouts[0].plannedDistance, 8);
  await tab(page, 'runners');
  assert.equal(await page.inputValue('#measurement-form [name=weightUnit]'), 'lb');
});

test('enabled reminders list events that are about to start', async t => {
  const { page } = await openApp(t, { data: appData({ workouts: [workout({ startTime: '10:30' })] }) });
  assert.equal(await page.locator('#reminders').isVisible(), false);
  await tab(page, 'settings');
  await page.check('#settings-form [name=remindersEnabled]');
  await page.click('#settings-form button[type=submit]');
  assert.match(await page.locator('#reminders-list').innerText(), /Training: Easy run · Ann/);
});

test('tabs work from the keyboard', async t => {
  const { page } = await openApp(t);
  await page.focus('#calendar-tab');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#dashboard-view').isVisible(), true);
  await page.keyboard.press('End');
  assert.equal(await page.locator('#settings-view').isVisible(), true);
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#calendar-view').isVisible(), true);
});

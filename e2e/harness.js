// Shared setup for the browser tests: a private server, a fixed clock and coverage collection.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { createServer } = require('../server');

const root = path.join(__dirname, '..');
const storageKey = 'strideboard-data-v1';
const now = '2026-06-15T10:00:00Z'; // A Monday.

// c8 only sees Node processes, so browser coverage is saved where it looks, mapped to the source files.
function saveCoverage(entries, origin) {
  const directory = process.env.NODE_V8_COVERAGE;
  if (!directory) return;
  const result = entries.filter(entry => entry.url.startsWith(`${origin}/`)).map(({ url, scriptId, functions }) => ({
    scriptId, functions, url: pathToFileURL(path.join(root, new URL(url).pathname.slice(1))).href
  }));
  fs.writeFileSync(path.join(directory, `coverage-browser-${process.pid}-${crypto.randomUUID()}.json`), JSON.stringify({ result }));
}

// Chromium drops a page's coverage when it reloads, so call this before anything that reloads it.
async function keepCoverage(page) {
  saveCoverage(await page.coverage.stopJSCoverage(), new URL(page.url()).origin);
  await page.coverage.startJSCoverage({ resetOnNavigation: false });
}

// Starts the app for one test. `data` is placed in browser storage before the app reads it.
async function openApp(t, { data } = {}) {
  const backupDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'strideboard-e2e-'));
  const server = createServer(backupDirectory);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const errors = [];
  const pages = [];
  const dialogs = { messages: [], answers: [] };
  // Registered before anything else can fail, so a broken test cannot leave the browser or server running.
  t.after(async () => {
    for (const page of pages) saveCoverage(await page.coverage.stopJSCoverage(), origin);
    await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(backupDirectory, { recursive: true, force: true });
    assert.deepEqual(errors, [], 'the app threw errors in the browser');
  });

  const context = await browser.newContext({ baseURL: origin, locale: 'en-US', timezoneId: 'UTC' });
  context.setDefaultTimeout(10000);

  async function newPage() {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    // Confirmations are accepted unless a test queues `false` in dialogs.answers.
    page.on('dialog', dialog => {
      dialogs.messages.push(dialog.message());
      return (dialogs.answers.shift() ?? true) ? dialog.accept() : dialog.dismiss();
    });
    await page.clock.setFixedTime(new Date(now));
    await page.coverage.startJSCoverage({ resetOnNavigation: false });
    pages.push(page);
    await page.goto('/');
    return page;
  }

  const page = await newPage();
  if (data) {
    await page.evaluate(([key, text]) => localStorage.setItem(key, text), [storageKey, JSON.stringify(data)]);
    await page.reload();
  }
  return { page, newPage, dialogs, backupDirectory };
}

const stored = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), storageKey);
const message = page => page.locator('#message').innerText();
const tab = (page, name) => page.click(`#${name}-tab`);

const runners = () => [{ id: 'ann', name: 'Ann', measurements: [] }, { id: 'ben', name: 'Ben', measurements: [] }];
const workout = changes => ({
  id: 'w1', profileId: 'ann', name: 'Easy run', date: '2026-06-15', startTime: '',
  plannedDistance: 8, actualDistance: null, plannedMinutes: 48, actualMinutes: null, notes: '', ...changes
});
const appData = changes => ({ profiles: runners(), workouts: [], races: [], ...changes });

module.exports = { openApp, keepCoverage, stored, message, tab, workout, appData, storageKey };

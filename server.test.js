const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createBackupStore } = require('./backup-store');
const { createServer } = require('./server');

const data = name => ({ profiles: [{ id: 'p', name }], workouts: [], races: [] });

function temporaryDirectory(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'strideboard-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('never replaces backups with empty data and skips unchanged data', t => {
  const store = createBackupStore(temporaryDirectory(t));
  assert.equal(store.save(data('Ann')), true);
  assert.equal(store.save(data('Ann')), false);
  assert.equal(store.save({ profiles: [], workouts: [], races: [] }), false);
  assert.throws(() => store.save({ profiles: 'none' }), RangeError);
  assert.equal(store.list().length, 1);
  assert.equal(store.read('..\\package.json'), null);
});

test('keeps recent backups and each earlier day\'s first and last copy', t => {
  const store = createBackupStore(temporaryDirectory(t));
  const save = (name, day, second) => store.save(data(name), new Date(Date.UTC(2027, 0, day, 12, 0, second)));
  save('first', 1, 0);
  save('middle', 1, 1);
  save('last', 1, 2);
  for (let index = 0; index < 60; index++) save(`busy ${index}`, 2, index);

  const names = store.list().map(backup => JSON.parse(store.read(backup.name)).profiles[0].name);
  assert.equal(names.length, 53);
  assert.equal(names[0], 'busy 59');
  assert.deepEqual(names.slice(-3), ['busy 0', 'last', 'first']);
});

test('serves only app files and accepts backups only from the app itself', async t => {
  const server = createServer(temporaryDirectory(t));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const host = `127.0.0.1:${port}`;
  const send = (url, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port, path: url, method, headers }, response => {
      let text = '';
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, text }));
    });
    request.on('error', reject);
    request.end(body);
  });
  const headers = { 'X-Strideboard': '1', Origin: `http://${host}`, 'Content-Type': 'application/json' };
  const post = changes => send('/api/backups', { method: 'POST', headers: { ...headers, ...changes }, body: JSON.stringify(data('Ann')) });

  const page = await send('/');
  assert.equal(page.status, 200);
  assert.match(page.headers['content-security-policy'], /default-src 'self'/);
  for (const url of ['/server.js', '/.git/config', '/package.json', '/..%5Cpackage.json']) {
    assert.equal((await send(url)).status, 404, url);
  }
  assert.equal((await send('/', { headers: { Host: 'attacker.example' } })).status, 403);
  assert.equal((await send('/api/backups')).status, 403);
  assert.equal((await post({ Origin: 'http://attacker.example' })).status, 403);
  assert.equal((await post({ 'Content-Type': 'text/plain' })).status, 403);

  assert.equal((await post({})).status, 200);
  const [backup] = JSON.parse((await send('/api/backups', { headers })).text).backups;
  assert.deepEqual(JSON.parse((await send(`/api/backups/${backup.name}`, { headers })).text), data('Ann'));
});

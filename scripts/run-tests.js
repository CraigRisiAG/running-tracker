// Runs the unit and browser tests, writing one JUnit file for each. Pass `ui` to run only the browser tests.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const inFolder = (folder, suffix) => fs.readdirSync(path.join(root, folder))
  .filter(file => file.endsWith(suffix)).map(file => path.join(folder, file));
const suites = { unit: inFolder('.', '.test.js'), ui: inFolder('e2e', '.e2e.js') };
const selected = process.argv[2] ? [process.argv[2]] : Object.keys(suites);

fs.mkdirSync(path.join(root, 'coverage'), { recursive: true });
for (const name of selected) {
  const { status } = spawnSync(process.execPath, [
    '--test',
    '--test-reporter=spec', '--test-reporter-destination=stdout',
    '--test-reporter=junit', `--test-reporter-destination=coverage/junit-${name}.xml`,
    ...suites[name]
  ], { cwd: root, stdio: 'inherit' });
  if (status !== 0) process.exitCode = 1;
}

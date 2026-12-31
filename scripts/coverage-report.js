const fs = require('node:fs');
const path = require('node:path');

// Minimum coverage for every file not listed in uiFiles. Raise these as coverage improves.
const minimums = { lines: 93, branches: 88, functions: 95 };
// Browser-only code with no automated tests yet: reported, but not held to the minimums.
const uiFiles = new Set(['app.js', 'data-safety.js']);

const root = path.join(__dirname, '..');
const metrics = Object.keys(minimums);
const read = file => fs.readFileSync(path.join(root, 'coverage', file), 'utf8');
const percent = ({ covered, total }) => total ? covered / total * 100 : 100;
const row = cells => `| ${cells.join(' | ')} |`;

const junit = read('junit.xml');
const count = name => Number(junit.match(new RegExp(`<!-- ${name} (\\d+) -->`))?.[1] ?? 0);

const { total: overall, ...files } = JSON.parse(read('coverage-summary.json'));
const entries = Object.entries(files)
  .map(([file, summary]) => [path.relative(root, file).replaceAll('\\', '/'), summary]);
const gated = entries.filter(([file]) => !uiFiles.has(file));
const gatedTotals = Object.fromEntries(metrics.map(metric => [metric, percent({
  covered: gated.reduce((sum, [, summary]) => sum + summary[metric].covered, 0),
  total: gated.reduce((sum, [, summary]) => sum + summary[metric].total, 0)
})]));
const failures = metrics.filter(metric => gatedTotals[metric] < minimums[metric]);

const values = summary => metrics.map(metric => `${percent(summary[metric]).toFixed(1)}%`);
const report = [
  `## Tests (Node ${process.version})`,
  '',
  `**${count('pass')} passed, ${count('fail')} failed, ${count('skipped')} skipped** of ${count('tests')}`,
  '',
  '## Coverage',
  '',
  row(['File', 'Lines', 'Branches', 'Functions']),
  row(['---', '---:', '---:', '---:']),
  ...entries.map(([file, summary]) => row([uiFiles.has(file) ? `${file} (UI, not gated)` : file, ...values(summary)])),
  row(['**All files**', ...values(overall)]),
  row(['**Gated files**', ...metrics.map(metric => `**${gatedTotals[metric].toFixed(1)}%**`)]),
  row(['Minimum for gated files', ...metrics.map(metric => `${minimums[metric]}%`)]),
  ''
].join('\n');

console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);

for (const metric of failures) {
  console.error(`Coverage of ${metric} is ${gatedTotals[metric].toFixed(1)}%, below the ${minimums[metric]}% minimum.`);
}
if (failures.length) process.exitCode = 1;

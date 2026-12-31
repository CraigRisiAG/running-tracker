const fs = require('node:fs');
const path = require('node:path');

// Minimum coverage, per group and combined across its files. Raise these as coverage improves.
const uiFiles = new Set(['app.js', 'data-safety.js']);
const groups = [
  // Every file not listed in uiFiles, so new files are held to these by default.
  { name: 'Logic and server', includes: file => !uiFiles.has(file), minimums: { lines: 93, branches: 88, functions: 95 } },
  // Covered by the browser tests. Chromium cannot report code that runs just before a page reload.
  { name: 'Browser UI', includes: file => uiFiles.has(file), minimums: { lines: 88, branches: 74, functions: 95 } }
];

const root = path.join(__dirname, '..');
const metrics = ['lines', 'branches', 'functions'];
const read = file => fs.readFileSync(path.join(root, 'coverage', file), 'utf8');
const percent = ({ covered, total }) => total ? covered / total * 100 : 100;
const row = cells => `| ${cells.join(' | ')} |`;

const testRow = (label, suite) => {
  const junit = read(`junit-${suite}.xml`);
  const count = name => junit.match(new RegExp(`<!-- ${name} (\\d+) -->`))?.[1] ?? '0';
  return row([label, count('pass'), count('fail'), count('skipped'), count('tests')]);
};

const { total: overall, ...files } = JSON.parse(read('coverage-summary.json'));
const entries = Object.entries(files)
  .map(([file, summary]) => [path.relative(root, file).replaceAll('\\', '/'), summary]);
const values = summary => metrics.map(metric => `${percent(summary[metric]).toFixed(1)}%`);
const failures = [];
const groupRows = groups.flatMap(({ name, includes, minimums }) => {
  const members = entries.filter(([file]) => includes(file));
  const totals = metrics.map(metric => percent({
    covered: members.reduce((sum, [, summary]) => sum + summary[metric].covered, 0),
    total: members.reduce((sum, [, summary]) => sum + summary[metric].total, 0)
  }));
  metrics.forEach((metric, index) => {
    if (totals[index] < minimums[metric]) {
      failures.push(`${name} ${metric} coverage is ${totals[index].toFixed(1)}%, below the ${minimums[metric]}% minimum.`);
    }
  });
  return [
    ...members.map(([file, summary]) => row([file, ...values(summary)])),
    row([`**${name}**`, ...totals.map(total => `**${total.toFixed(1)}%**`)]),
    row([`${name} minimum`, ...metrics.map(metric => `${minimums[metric]}%`)])
  ];
});

const report = [
  `## Tests (Node ${process.version})`,
  '',
  row(['Suite', 'Passed', 'Failed', 'Skipped', 'Total']),
  row(['---', '---:', '---:', '---:', '---:']),
  testRow('Unit', 'unit'),
  testRow('Browser UI', 'ui'),
  '',
  '## Coverage',
  '',
  row(['File', 'Lines', 'Branches', 'Functions']),
  row(['---', '---:', '---:', '---:']),
  ...groupRows,
  row(['**All files**', ...values(overall)]),
  ''
].join('\n');

console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);

for (const failure of failures) console.error(failure);
if (failures.length) process.exitCode = 1;

const fs = require('node:fs');
const path = require('node:path');
const { isValidData, hasRecords } = require('./tracker');

const namePattern = /^strideboard-(\d{8})T\d{9}Z\.json$/;
const recentLimit = 50;
const dayLimit = 60;

function createBackupStore(directory) {
  function names() {
    try {
      return fs.readdirSync(directory).filter(name => namePattern.test(name)).sort();
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  function read(name) {
    if (!namePattern.test(name)) return null;
    try {
      return fs.readFileSync(path.join(directory, name), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  // Keeps the newest backups, plus each day's first and last so a burst of edits cannot push out older history.
  function prune() {
    const all = names();
    const keep = new Set(all.slice(-recentLimit));
    const days = new Map();
    for (const name of all) {
      const day = namePattern.exec(name)[1];
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(name);
    }
    for (const entries of Array.from(days.values()).slice(-dayLimit)) {
      keep.add(entries[0]);
      keep.add(entries[entries.length - 1]);
    }
    for (const name of all) {
      if (!keep.has(name)) fs.rmSync(path.join(directory, name), { force: true });
    }
  }

  function save(data, now = new Date()) {
    if (!isValidData(data)) throw new RangeError('This is not Strideboard data.');
    if (!hasRecords(data)) return false;
    const content = JSON.stringify(data);
    const latest = names().pop();
    if (latest && read(latest) === content) return false;

    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    // Names must stay in save order, even within one millisecond or after the clock moves back.
    let time = now.getTime();
    const fileName = () => `strideboard-${new Date(time).toISOString().replace(/[-:.]/g, '')}.json`;
    while (latest && fileName() <= latest) time++;
    const target = path.join(directory, fileName());
    fs.writeFileSync(`${target}.tmp`, content, { mode: 0o600, flush: true });
    fs.renameSync(`${target}.tmp`, target);
    prune();
    return true;
  }

  function list() {
    return names().reverse().flatMap(name => {
      try {
        const data = JSON.parse(read(name));
        if (!isValidData(data)) return [];
        const stamp = name.slice('strideboard-'.length, -'.json'.length);
        return [{
          name,
          createdAt: stamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(\d{3})Z$/, '$1-$2-$3T$4:$5:$6.$7Z'),
          profiles: data.profiles.length,
          workouts: data.workouts.length,
          races: data.races.length
        }];
      } catch (error) {
        console.error(`Skipping unreadable backup ${name}:`, error.message);
        return [];
      }
    });
  }

  return { directory, save, list, read };
}

module.exports = { createBackupStore };

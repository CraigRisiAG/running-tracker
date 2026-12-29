(function (root) {
  root.DataSafety = function ({ storageKey, currentData, isStorageReadable, notify }) {
    const $ = selector => document.querySelector(selector);
    const count = (value, noun) => `${value} ${noun}${value === 1 ? '' : 's'}`;
    const describe = (profiles, workouts, races) => `${count(profiles, 'runner')}, ${count(workouts, 'workout')}, ${count(races, 'race')}`;
    let queue = Promise.resolve();

    async function request(url, options = {}) {
      const response = await fetch(url, { ...options, headers: { ...options.headers, 'X-Strideboard': '1' } });
      if (!response.ok) throw new Error(`Backup request failed (${response.status}).`);
      return response.json();
    }

    function backup() {
      const data = currentData();
      if (!Tracker.hasRecords(data)) return Promise.resolve(true);
      const body = JSON.stringify(data);
      // Queued so that an older save can never be written after a newer one.
      queue = queue.then(async () => {
        try {
          await request('/api/backups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
          $('#backup-warning').hidden = true;
          if (!$('#settings-view').hidden) await refresh();
          return true;
        } catch {
          $('#backup-warning').hidden = false;
          return false;
        }
      });
      return queue;
    }

    async function refresh() {
      const select = $('#backup-list');
      const status = $('#backup-status');
      try {
        const { directory, backups } = await request('/api/backups');
        const selected = select.value;
        select.replaceChildren(...backups.map(item => new Option(
          `${new Date(item.createdAt).toLocaleString()} · ${describe(item.profiles, item.workouts, item.races)}`,
          item.name
        )));
        if (backups.some(item => item.name === selected)) select.value = selected;
        status.textContent = backups.length
          ? `Latest backup: ${new Date(backups[0].createdAt).toLocaleString()}. Folder: ${directory}`
          : `No backups yet. They will be saved in ${directory}`;
        $('#restore-backup').disabled = !backups.length;
        return backups;
      } catch {
        status.textContent = 'Automatic backups are unavailable. Restart the app with npm start.';
        $('#restore-backup').disabled = true;
        return [];
      }
    }

    async function restore(data) {
      if (!Tracker.isValidData(data)) {
        notify('That file is not a valid Strideboard backup. Nothing was changed.');
        return;
      }
      const summary = describe(data.profiles.length, data.workouts.length, data.races.length);
      if (!confirm(`Replace the data in this browser with this backup (${summary})? Changes made after the backup will no longer be shown.`)) return;
      try {
        if (!isStorageReadable()) {
          const unreadable = localStorage.getItem(storageKey);
          if (unreadable !== null) localStorage.setItem(`${storageKey}-unreadable`, unreadable);
        } else if (!await backup()
          && !confirm('Your current data could not be backed up first. Restore anyway and lose it?')) {
          return;
        }
        localStorage.setItem(storageKey, JSON.stringify(data));
        location.reload();
      } catch {
        notify('Could not restore the backup. Check your browser storage settings.');
      }
    }

    function download() {
      try {
        const content = isStorageReadable() ? JSON.stringify(currentData(), null, 2) : localStorage.getItem(storageKey);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([content || ''], { type: 'application/json' }));
        link.download = `strideboard-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      } catch {
        notify('Could not read your data to download it.');
      }
    }

    $('#download-backup').addEventListener('click', download);
    $('#restore-backup').addEventListener('click', async () => {
      try {
        await restore(await request(`/api/backups/${encodeURIComponent($('#backup-list').value)}`));
      } catch {
        notify('Could not read that backup.');
      }
    });
    $('#restore-file').addEventListener('change', async event => {
      const input = event.currentTarget;
      const file = input.files[0];
      if (!file) return;
      try {
        await restore(JSON.parse(await file.text()));
      } catch {
        notify('That file is not a valid Strideboard backup. Nothing was changed.');
      }
      input.value = '';
    });
    $('#settings-tab').addEventListener('click', refresh);
    $('#open-restore').addEventListener('click', () => $('#settings-tab').click());

    async function start() {
      // Asks the browser not to evict this data when disk space is low.
      navigator.storage?.persist?.().catch(() => {});
      if (isStorageReadable() && Tracker.hasRecords(currentData())) {
        await backup();
        return;
      }
      const backups = await refresh();
      $('#restore-notice').hidden = !backups.length;
    }

    return { backup, start };
  };
})(window);

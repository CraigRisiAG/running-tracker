(() => {
  const key = 'strideboard-data-v1';
  const $ = selector => document.querySelector(selector);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const format = value => Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const id = () => crypto.randomUUID();
  const empty = () => ({ profiles: [], workouts: [], races: [] });
  let state;
  let storageAvailable = true;
  let editingWorkout = null;
  let editingRace = null;

  try {
    const saved = localStorage.getItem(key);
    state = saved ? JSON.parse(saved) : empty();
    if (!Array.isArray(state.profiles) || !Array.isArray(state.workouts) || !Array.isArray(state.races)) throw new Error('Invalid data');
  } catch {
    state = empty();
    storageAvailable = false;
    $('#message').textContent = 'Could not load saved data. Check your browser storage settings.';
  }
  let savedState = structuredClone(state);

  function save() {
    try {
      if (!storageAvailable) throw new Error('Storage unavailable');
      localStorage.setItem(key, JSON.stringify(state));
      savedState = structuredClone(state);
      render();
      return true;
    } catch {
      state = structuredClone(savedState);
      render();
      $('#message').textContent = 'Could not save your changes. Check your browser storage settings.';
      return false;
    }
  }

  function notify(message) {
    $('#message').textContent = message;
  }

  function render() {
    const currentFilter = $('#profile-filter').value;
    const options = state.profiles.map(profile => `<option value="${escape(profile.id)}">${escape(profile.name)}</option>`).join('');
    $('#profile-filter').innerHTML = '<option value="">All runners</option>' + options;
    $('#profile-filter').value = state.profiles.some(profile => profile.id === currentFilter) ? currentFilter : '';
    document.querySelectorAll('.profile-select').forEach(select => {
      const selected = select.value;
      select.innerHTML = '<option value="">Select a runner</option>' + options;
      if (state.profiles.some(profile => profile.id === selected)) select.value = selected;
    });

    $('#runner-count').textContent = state.profiles.length;
    $('#profiles').innerHTML = state.profiles.length ? state.profiles.map(profile => `
      <div class="profile-item"><span class="avatar">${escape(profile.name.trim().charAt(0).toUpperCase())}</span><strong>${escape(profile.name)}</strong><button class="icon-button" data-action="delete-profile" data-id="${escape(profile.id)}" aria-label="Delete ${escape(profile.name)}">×</button></div>`).join('') : '<p class="empty-small">Add a runner to get started.</p>';

    const breakdown = Tracker.totals(state.profiles, state.workouts, state.races);
    $('#metric-runners').textContent = state.profiles.length;
    $('#metric-planned').textContent = format(breakdown.reduce((sum, item) => sum + item.planned, 0));
    $('#metric-actual').textContent = format(breakdown.reduce((sum, item) => sum + item.actual, 0));
    $('#metric-races').textContent = state.races.length;
    $('#breakdown').innerHTML = breakdown.length ? `<div class="breakdown-header"><span>RUNNER</span><span>PLANNED</span><span>ACTUAL</span><span>RACES</span></div>` + breakdown.map(item => `
      <div class="breakdown-row"><span><span class="avatar">${escape(item.profile.name.trim().charAt(0).toUpperCase())}</span> <strong>${escape(item.profile.name)}</strong></span><span>${format(item.planned)} km</span><span>${format(item.actual)} km</span><span>${item.races}</span></div>`).join('') : '<div class="empty-state compact">Your runners’ progress will show up here.</div>';

    const filter = $('#profile-filter').value;
    const entries = [
      ...state.workouts.map(entry => ({ ...entry, kind: 'workout' })),
      ...state.races.map(entry => ({ ...entry, kind: 'race' }))
    ].filter(entry => !filter || entry.profileId === filter)
      .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
    $('#calendar').innerHTML = entries.length ? entries.map(entry => {
      const profile = state.profiles.find(item => item.id === entry.profileId);
      const date = new Date(`${entry.date}T12:00:00`);
      const detail = entry.kind === 'race'
        ? `${format(entry.distance)} km`
        : `Planned: ${entry.plannedDistance === null ? '—' : `${format(entry.plannedDistance)} km`}${entry.plannedMinutes === null ? '' : ` · ${format(entry.plannedMinutes)} min`} <span class="separator">/</span> Actual: ${entry.actualDistance === null ? '—' : `${format(entry.actualDistance)} km`}${entry.actualMinutes === null ? '' : ` · ${format(entry.actualMinutes)} min`}`;
      return `<article class="calendar-entry">
        <div class="date-block"><span>${escape(date.toLocaleDateString(undefined, { month: 'short' }))}</span><strong>${escape(date.getDate())}</strong><small>${escape(date.getFullYear())}</small></div>
        <div class="entry-marker ${entry.kind}">${entry.kind === 'race' ? '⚑' : '↗'}</div>
        <div class="entry-body"><div class="entry-title"><strong>${escape(entry.name)}</strong><span class="badge ${entry.kind}">${entry.kind === 'race' ? 'RACE' : 'WORKOUT'}</span></div><p>${escape(profile ? profile.name : 'Unknown runner')} <span class="separator">·</span> ${detail}</p>${entry.notes ? `<p class="entry-notes">${escape(entry.notes)}</p>` : ''}</div>
        <div class="entry-actions"><button data-action="edit-${entry.kind}" data-id="${escape(entry.id)}">Edit</button><button data-action="delete-${entry.kind}" data-id="${escape(entry.id)}">Delete</button></div>
      </article>`;
    }).join('') : '<div class="empty-state"><div class="empty-icon">↗</div><strong>A fresh start awaits.</strong><p>Add a runner, then plan a workout or race to fill your calendar.</p></div>';
  }

  $('#profile-form').addEventListener('submit', event => {
    event.preventDefault();
    const name = event.currentTarget.elements.name.value.trim();
    if (!name) return;
    state.profiles.push({ id: id(), name });
    if (save()) {
      event.currentTarget.reset();
      notify(`${name} added.`);
    }
  });

  $('#profile-filter').addEventListener('change', render);

  function resetWorkout() {
    editingWorkout = null;
    $('#workout-form').reset();
    $('#form-title').textContent = 'Add a workout';
    $('#workout-submit').innerHTML = 'Add workout <span>↗</span>';
    $('#cancel-edit').hidden = true;
  }

  function resetRace() {
    editingRace = null;
    $('#race-form').reset();
    $('#race-form-title').textContent = 'Add a race';
    $('#race-submit').innerHTML = 'Add race <span>↗</span>';
    $('#cancel-race-edit').hidden = true;
  }

  $('#cancel-edit').addEventListener('click', resetWorkout);
  $('#cancel-race-edit').addEventListener('click', resetRace);

  $('#workout-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.elements.name.value.trim();
    if (!name || !state.profiles.some(profile => profile.id === form.elements.profileId.value)) return;
    const entry = {
      id: editingWorkout || id(), profileId: form.elements.profileId.value, name,
      date: form.elements.date.value,
      plannedDistance: Tracker.number(form.elements.plannedDistance.value),
      actualDistance: Tracker.number(form.elements.actualDistance.value),
      plannedMinutes: Tracker.number(form.elements.plannedMinutes.value),
      actualMinutes: Tracker.number(form.elements.actualMinutes.value),
      notes: form.elements.notes.value.trim()
    };
    if (editingWorkout) state.workouts = state.workouts.map(item => item.id === editingWorkout ? entry : item);
    else state.workouts.push(entry);
    if (save()) {
      resetWorkout();
      notify('Workout saved.');
    }
  });

  $('#race-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.elements.name.value.trim();
    if (!name || !state.profiles.some(profile => profile.id === form.elements.profileId.value)) return;
    const entry = { id: editingRace || id(), profileId: form.elements.profileId.value, name, date: form.elements.date.value, distance: Tracker.number(form.elements.distance.value) };
    if (editingRace) state.races = state.races.map(item => item.id === editingRace ? entry : item);
    else state.races.push(entry);
    if (save()) {
      resetRace();
      notify('Race saved.');
    }
  });

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action, id: entryId } = button.dataset;
    if (action === 'delete-profile') {
      const profile = state.profiles.find(item => item.id === entryId);
      if (!profile || !confirm(`Delete ${profile.name} and all their workouts and races?`)) return;
      state.profiles = state.profiles.filter(item => item.id !== entryId);
      state.workouts = state.workouts.filter(item => item.profileId !== entryId);
      state.races = state.races.filter(item => item.profileId !== entryId);
      resetWorkout();
      resetRace();
      save();
      return;
    }
    const kind = action.endsWith('workout') ? 'workout' : 'race';
    const collection = kind === 'workout' ? 'workouts' : 'races';
    const entry = state[collection].find(item => item.id === entryId);
    if (!entry) return;
    if (action.startsWith('delete-')) {
      if (!confirm(`Delete ${entry.name}?`)) return;
      state[collection] = state[collection].filter(item => item.id !== entryId);
      if (editingWorkout === entryId) resetWorkout();
      if (editingRace === entryId) resetRace();
      save();
    } else if (action.startsWith('edit-')) {
      const form = $(`#${kind}-form`);
      Object.keys(entry).forEach(field => {
        if (form.elements[field]) form.elements[field].value = entry[field] ?? '';
      });
      if (kind === 'workout') {
        editingWorkout = entryId;
        $('#form-title').textContent = 'Edit workout';
        $('#workout-submit').innerHTML = 'Save workout <span>↗</span>';
        $('#cancel-edit').hidden = false;
      } else {
        editingRace = entryId;
        $('#race-form-title').textContent = 'Edit race';
        $('#race-submit').innerHTML = 'Save race <span>↗</span>';
        $('#cancel-race-edit').hidden = false;
      }
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      form.elements.name.focus({ preventScroll: true });
    }
  });

  $('#import-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const profileId = form.elements.profileId.value;
    const file = form.elements.file.files[0];
    if (!file || !state.profiles.some(profile => profile.id === profileId)) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Choose a GPX file smaller than 10 MB.');
      const xml = new DOMParser().parseFromString(await file.text(), 'application/xml');
      if (xml.querySelector('parsererror') || xml.documentElement.localName !== 'gpx') throw new Error('This is not a valid GPX file.');
      const points = [];
      const segments = Array.from(xml.getElementsByTagNameNS('*', 'trkseg'));
      segments.forEach((segment, segmentIndex) => {
        Array.from(segment.getElementsByTagNameNS('*', 'trkpt')).forEach(point => {
          const lat = Number(point.getAttribute('lat')), lon = Number(point.getAttribute('lon'));
          if (!point.hasAttribute('lat') || !point.hasAttribute('lon') || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
          const timeText = point.getElementsByTagNameNS('*', 'time')[0]?.textContent;
          const time = timeText ? Date.parse(timeText) : NaN;
          points.push({ lat, lon, time, segment: segmentIndex });
        });
      });
      const times = points.map(point => point.time).filter(Number.isFinite);
      if (points.length < 2 || !times.length) throw new Error('The GPX file needs at least two track points and a timestamp.');
      const first = new Date(times[0]);
      const date = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-${String(first.getDate()).padStart(2, '0')}`;
      const name = xml.getElementsByTagNameNS('*', 'trk')[0]?.getElementsByTagNameNS('*', 'name')[0]?.textContent.trim() || file.name.replace(/\.gpx$/i, '') || 'Imported activity';
      if (!state.profiles.some(profile => profile.id === profileId)) throw new Error('The selected runner no longer exists.');
      state.workouts.push({
        id: id(), profileId, name: name.slice(0, 100), date,
        plannedDistance: null, plannedMinutes: null,
        actualDistance: Math.round(Tracker.distanceKm(points) * 100) / 100,
        actualMinutes: times.length > 1 && times[times.length - 1] >= times[0] ? Math.round((times[times.length - 1] - times[0]) / 600) / 100 : null,
        notes: 'Imported from GPX'
      });
      if (save()) {
        form.reset();
        notify('Activity imported. Edit the workout to add your plan.');
      }
    } catch (error) {
      notify(error.message || 'Could not import this activity.');
    }
  });

  render();
})();

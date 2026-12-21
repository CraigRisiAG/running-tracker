(() => {
  const key = 'strideboard-data-v1';
  const $ = selector => document.querySelector(selector);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const format = value => Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const id = () => crypto.randomUUID();
  const dateString = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const displayDate = value => new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const today = dateString(new Date());
  const empty = () => ({ profiles: [], workouts: [], races: [] });
  let state;
  let storageAvailable = true;
  let editingWorkout = null;
  let editingRace = null;
  let selectedDate = today;
  let displayedMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let pendingSeriesAction = null;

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

  function renderCalendar() {
    const dates = Tracker.monthGrid(displayedMonth.getFullYear(), displayedMonth.getMonth());
    const filter = $('#profile-filter').value;
    const monthLabel = displayedMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    $('#calendar-month-label').textContent = monthLabel;
    $('#calendar').setAttribute('aria-label', `${monthLabel} calendar`);
    $('#selected-date-label').textContent = displayDate(selectedDate);

    const eventsByDate = new Map();
    [...state.workouts.map(entry => ({ ...entry, kind: 'workout' })), ...state.races.map(entry => ({ ...entry, kind: 'race' }))]
      .filter(entry => entry.date >= dates[0] && entry.date <= dates[dates.length - 1] && (!filter || entry.profileId === filter))
      .forEach(entry => {
        const events = eventsByDate.get(entry.date) || [];
        events.push(entry);
        eventsByDate.set(entry.date, events);
      });

    $('#calendar').innerHTML = dates.map(date => {
      const current = new Date(`${date}T12:00:00`);
      const inMonth = current.getMonth() === displayedMonth.getMonth();
      const classes = ['calendar-day'];
      if (!inMonth) classes.push('other-month');
      if (date > today) classes.push('future-date');
      if (date === today) classes.push('today');
      if (date === selectedDate) classes.push('selected');
      const events = (eventsByDate.get(date) || []).sort((a, b) => a.name.localeCompare(b.name));
      const eventMarkup = events.map(entry => {
        const profile = state.profiles.find(item => item.id === entry.profileId);
        if (entry.kind === 'race') {
          return `<div class="calendar-event race"><button type="button" class="calendar-event-main" data-action="edit-race" data-id="${escape(entry.id)}" aria-label="Edit race ${escape(entry.name)}"><span class="event-label">RACE</span><strong>${escape(entry.name)}</strong><small>${format(entry.distance)} km · ${escape(profile ? profile.name : 'Unknown runner')}</small></button><button type="button" class="event-delete" data-action="delete-race" data-id="${escape(entry.id)}" aria-label="Delete race ${escape(entry.name)}" title="Delete race">×</button></div>`;
        }

        const hasActual = entry.actualDistance !== null && entry.actualDistance !== undefined
          || entry.actualMinutes !== null && entry.actualMinutes !== undefined;
        const missed = date < today && !hasActual;
        const upcoming = date > today && !hasActual;
        const status = missed ? 'missed' : hasActual ? 'complete' : upcoming ? 'upcoming' : 'workout';
        const statusLabel = missed ? 'MISSED' : hasActual ? 'ACTUAL LOGGED' : upcoming ? 'UPCOMING' : 'TRAINING';
        const plan = [
          entry.plannedDistance === null || entry.plannedDistance === undefined ? null : `${format(entry.plannedDistance)} km`,
          entry.plannedMinutes === null || entry.plannedMinutes === undefined ? null : `${format(entry.plannedMinutes)} min`
        ].filter(Boolean).join(' · ') || '—';
        const actual = [
          entry.actualDistance === null || entry.actualDistance === undefined ? null : `${format(entry.actualDistance)} km`,
          entry.actualMinutes === null || entry.actualMinutes === undefined ? null : `${format(entry.actualMinutes)} min`
        ].filter(Boolean).join(' · ') || '—';
        return `<div class="calendar-event ${status}"><button type="button" class="calendar-event-main" data-action="edit-workout" data-id="${escape(entry.id)}" aria-label="Edit training ${escape(entry.name)}"><span class="event-label">${statusLabel}</span><strong>${escape(entry.name)}</strong><small>Plan ${plan}</small><small>${escape(profile ? profile.name : 'Unknown runner')} · Actual ${actual}</small></button><button type="button" class="event-delete" data-action="delete-workout" data-id="${escape(entry.id)}" aria-label="Delete training ${escape(entry.name)}" title="Delete training">×</button></div>`;
      }).join('');
      return `<section class="${classes.join(' ')}" role="gridcell" aria-selected="${date === selectedDate}"><button type="button" class="day-select" data-action="select-date" data-date="${date}" aria-label="Select ${escape(displayDate(date))}" aria-pressed="${date === selectedDate}"><span>${current.getDate()}</span></button><div class="day-events">${eventMarkup}</div></section>`;
    }).join('');
  }

  function renderDashboard() {
    const selectedProfile = $('#dashboard-profile-filter').value;
    const currentMonth = new Date(`${today}T12:00:00`);
    const monthDates = Array.from({ length: 12 }, (_, index) => new Date(
      currentMonth.getFullYear(),
      currentMonth.getMonth() - 11 + index,
      1
    ));
    const monthKeys = monthDates.map(date => dateString(date).slice(0, 7));
    const workouts = state.workouts.filter(workout => !selectedProfile || workout.profileId === selectedProfile);
    const mileage = Tracker.monthlyMileage(workouts, monthKeys);
    const maxDistance = Math.max(0, ...mileage.map(month => Math.max(month.planned, month.actual))) || 1;
    const actualTotal = mileage.reduce((sum, month) => sum + month.actual, 0);
    const profileName = state.profiles.find(profile => profile.id === selectedProfile)?.name;
    $('#mileage-summary').textContent = `${format(actualTotal)} km actual distance logged in the last 12 months${profileName ? ` for ${profileName}` : ' across all runners'}.`;
    $('#actual-mileage-chart').innerHTML = mileage.map((month, index) => {
      const monthLabel = monthDates[index].toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
      const plannedWidth = Math.min(100, (month.planned / maxDistance) * 100);
      const actualWidth = Math.min(100, (month.actual / maxDistance) * 100);
      return `<div class="month-bar-row"><span class="month-bar-label">${escape(monthLabel)}</span><div class="month-bar-pair"><div class="bar-track" aria-label="${format(month.planned)} km planned"><span class="planned-bar" style="width:${plannedWidth}%"></span></div><div class="bar-track" aria-label="${format(month.actual)} km actual"><span class="actual-bar" style="width:${actualWidth}%"></span></div></div><span class="month-bar-values"><strong>${format(month.actual)} km</strong><small>Plan ${format(month.planned)} km</small></span></div>`;
    }).join('');
  }

  function render() {
    const currentFilter = $('#profile-filter').value;
    const currentDashboardFilter = $('#dashboard-profile-filter').value;
    const options = state.profiles.map(profile => `<option value="${escape(profile.id)}">${escape(profile.name)}</option>`).join('');
    $('#profile-filter').innerHTML = '<option value="">All runners</option>' + options;
    $('#profile-filter').value = state.profiles.some(profile => profile.id === currentFilter) ? currentFilter : '';
    $('#dashboard-profile-filter').innerHTML = '<option value="">All runners</option>' + options;
    $('#dashboard-profile-filter').value = state.profiles.some(profile => profile.id === currentDashboardFilter) ? currentDashboardFilter : '';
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
    renderDashboard();
    renderCalendar();
  }

  $('#dashboard-profile-filter').addEventListener('change', renderDashboard);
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
    $('#repeat-control').hidden = false;
    $('#workout-form').reset();
    $('#form-title').textContent = 'Add a workout';
    $('#workout-submit').innerHTML = 'Add workout <span>↗</span>';
    $('#cancel-edit').hidden = true;
    syncRecurrenceControls();
  }

  function syncRecurrenceControls() {
    const form = $('#workout-form');
    const repeating = form.elements.repeat.checked && !editingWorkout;
    $('#repeat-options').hidden = !repeating;
    $('#weekday-picker').hidden = !repeating || form.elements.repeatFrequency.value !== 'weekdays';
    form.elements.repeatEndDate.required = repeating;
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
  $('#workout-form').elements.repeat.addEventListener('change', syncRecurrenceControls);
  $('#workout-form').elements.repeatFrequency.addEventListener('change', syncRecurrenceControls);

  $('#workout-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const wasEditing = Boolean(editingWorkout);
    const name = form.elements.name.value.trim();
    if (!name || !state.profiles.some(profile => profile.id === form.elements.profileId.value)) return;
    const entry = {
      id: editingWorkout ? editingWorkout.id : id(), profileId: form.elements.profileId.value, name,
      date: form.elements.date.value,
      plannedDistance: Tracker.number(form.elements.plannedDistance.value),
      actualDistance: Tracker.number(form.elements.actualDistance.value),
      plannedMinutes: Tracker.number(form.elements.plannedMinutes.value),
      actualMinutes: Tracker.number(form.elements.actualMinutes.value),
      notes: form.elements.notes.value.trim()
    };
    if (editingWorkout) {
      state.workouts = Tracker.updateWorkoutScope(state.workouts, editingWorkout.id, entry, editingWorkout.scope);
    } else if (form.elements.repeat.checked) {
      if (entry.actualDistance !== null || entry.actualMinutes !== null) {
        notify('Log actual results on each occurrence after the run. Clear actual values to create this repeat schedule.');
        return;
      }
      try {
        const weekdays = Array.from(form.querySelectorAll('input[name="weekdays"]:checked'), input => Number(input.value));
        const dates = Tracker.recurrenceDates(entry.date, form.elements.repeatEndDate.value, form.elements.repeatFrequency.value, weekdays);
        if (!dates.length) {
          notify('No repeat dates match that pattern and date range.');
          return;
        }
        const seriesId = id();
        state.workouts.push(...dates.map(date => ({ ...entry, id: id(), date, seriesId })));
      } catch (error) {
        notify(error.message || 'Could not create this repeat schedule.');
        return;
      }
    } else {
      state.workouts.push(entry);
    }
    if (save()) {
      resetWorkout();
      notify(wasEditing ? 'Workout updated.' : 'Workout saved.');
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

  function beginWorkoutEdit(entry, scope) {
    const form = $('#workout-form');
    form.reset();
    Object.keys(entry).forEach(field => {
      if (form.elements[field] && typeof form.elements[field].value === 'string') {
        form.elements[field].value = entry[field] ?? '';
      }
    });
    editingWorkout = { id: entry.id, scope };
    $('#repeat-control').hidden = true;
    $('#form-title').textContent = 'Edit workout';
    $('#workout-submit').innerHTML = 'Save workout <span>↗</span>';
    $('#cancel-edit').hidden = false;
    syncRecurrenceControls();
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    form.elements.name.focus({ preventScroll: true });
  }

  function beginRaceEdit(entry) {
    const form = $('#race-form');
    form.reset();
    Object.keys(entry).forEach(field => {
      if (form.elements[field] && typeof form.elements[field].value === 'string') {
        form.elements[field].value = entry[field] ?? '';
      }
    });
    editingRace = entry.id;
    $('#race-form-title').textContent = 'Edit race';
    $('#race-submit').innerHTML = 'Save race <span>↗</span>';
    $('#cancel-race-edit').hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    form.elements.name.focus({ preventScroll: true });
  }

  function openSeriesDialog(action, entry) {
    pendingSeriesAction = { action, id: entry.id };
    $('#series-dialog-title').textContent = action === 'edit' ? 'Edit recurring training' : 'Delete recurring training';
    $('#series-dialog-copy').textContent = action === 'edit'
      ? 'Choose which occurrences to update. Changing the date shifts the selected occurrences by the same number of days.'
      : 'Choose which occurrences to remove.';
    $('#series-dialog').showModal();
  }

  function addEvent(kind) {
    const form = $(`#${kind}-form`);
    if (kind === 'workout') resetWorkout();
    else resetRace();
    form.elements.date.value = selectedDate;
    const filteredProfile = $('#profile-filter').value;
    if (filteredProfile) form.elements.profileId.value = filteredProfile;
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    form.elements.name.focus({ preventScroll: true });
  }

  function selectTab(selectedTab) {
    const showCalendar = selectedTab === 'calendar';
    $('#calendar-view').hidden = !showCalendar;
    $('#dashboard-view').hidden = showCalendar;
    document.querySelectorAll('[data-tab]').forEach(tab => {
      const selected = tab.dataset.tab === selectedTab;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    if (!showCalendar) renderDashboard();
  }

  document.addEventListener('click', event => {
    const tab = event.target.closest('[data-tab]');
    if (tab) {
      selectTab(tab.dataset.tab);
      return;
    }
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const { action, id: entryId } = button.dataset;
    if (action === 'previous-month' || action === 'next-month') {
      displayedMonth = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth() + (action === 'next-month' ? 1 : -1), 1);
      selectedDate = dateString(displayedMonth);
      renderCalendar();
      return;
    }
    if (action === 'today') {
      displayedMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      selectedDate = today;
      renderCalendar();
      return;
    }
    if (action === 'select-date') {
      selectedDate = button.dataset.date;
      const selected = new Date(`${selectedDate}T12:00:00`);
      displayedMonth = new Date(selected.getFullYear(), selected.getMonth(), 1);
      renderCalendar();
      return;
    }
    if (action === 'add-workout' || action === 'add-race') {
      addEvent(action === 'add-workout' ? 'workout' : 'race');
      return;
    }
    if (action === 'cancel-series-dialog') {
      pendingSeriesAction = null;
      $('#series-dialog').close();
      return;
    }
    if (action === 'apply-series-scope') {
      if (!pendingSeriesAction) return;
      const pending = pendingSeriesAction;
      pendingSeriesAction = null;
      $('#series-dialog').close();
      const entry = state.workouts.find(item => item.id === pending.id);
      if (!entry) return;
      if (pending.action === 'edit') {
        beginWorkoutEdit(entry, button.dataset.scope);
      } else {
        state.workouts = Tracker.deleteWorkoutScope(state.workouts, entry.id, button.dataset.scope);
        if (editingWorkout && editingWorkout.id === entry.id) resetWorkout();
        if (save()) notify('Recurring training deleted.');
      }
      return;
    }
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
      if (kind === 'workout' && entry.seriesId) {
        openSeriesDialog('delete', entry);
        return;
      }
      if (!confirm(`Delete ${entry.name}?`)) return;
      if (kind === 'workout') state.workouts = Tracker.deleteWorkoutScope(state.workouts, entryId, 'one');
      else state.races = state.races.filter(item => item.id !== entryId);
      if (editingWorkout && editingWorkout.id === entryId) resetWorkout();
      if (editingRace === entryId) resetRace();
      save();
    } else if (action.startsWith('edit-')) {
      if (kind === 'workout') {
        if (entry.seriesId) openSeriesDialog('edit', entry);
        else beginWorkoutEdit(entry, 'one');
      } else {
        beginRaceEdit(entry);
      }
    }
  });

  $('#series-dialog').addEventListener('close', () => {
    pendingSeriesAction = null;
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

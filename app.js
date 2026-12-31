(() => {
  const key = 'strideboard-data-v1';
  const $ = selector => document.querySelector(selector);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const format = value => Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const id = () => crypto.randomUUID();
  const dateString = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const displayDate = value => new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  let today = dateString(new Date());
  const empty = () => ({ profiles: [], workouts: [], races: [] });
  let state;
  let storageAvailable = true;
  let editingWorkout = null;
  let editingRace = null;
  let raceResultDraft = new Map();
  let editingProfileId = null;
  let editingMeasurementId = null;
  let editingMeasurementProfileId = null;
  let measurementFormDirty = false;
  let selectedProfileId = null;
  let selectedDate = today;
  let displayedMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let pendingSeriesAction = null;

  let storedText = null;
  let savedState;

  function loadStored() {
    try {
      storedText = localStorage.getItem(key);
      state = storedText ? JSON.parse(storedText) : empty();
      if (!Array.isArray(state.profiles) || !Array.isArray(state.workouts) || !Array.isArray(state.races)) throw new Error('Invalid data');
      if (state.settings && (!['km', 'mi'].includes(state.settings.distanceUnit)
        || !['metric', 'imperial'].includes(state.settings.measurementSystem))) throw new Error('Invalid settings');
      storageAvailable = true;
    } catch {
      state = empty();
      storageAvailable = false;
      $('#message').textContent = 'Could not load saved data. It has not been changed; restore a backup in Settings.';
    }
    savedState = structuredClone(state);
  }
  loadStored();

  const settings = () => state.settings || { distanceUnit: 'km', measurementSystem: 'metric' };
  const distanceUnit = () => settings().distanceUnit;
  const displayDistance = value => format(Tracker.distanceFromKm(value, distanceUnit()));
  const distanceText = value => `${displayDistance(value)} ${distanceUnit()}`;
  const inputNumber = value => value === null ? '' : String(value);

  function displayPace(minutesPerKm) {
    if (minutesPerKm === null) return '—';
    const seconds = Math.round(minutesPerKm * 60 / Tracker.distanceFromKm(1, distanceUnit()));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} /${distanceUnit()}`;
  }

  function readDistance(input, unit) {
    if (input.dataset.distanceInput === input.value && input.dataset.distanceUnit === unit) {
      return Number(input.dataset.distanceKm);
    }
    return Tracker.distanceToKm(input.value, unit);
  }

  function writeDistance(input, valueKm, unit) {
    input.value = inputNumber(Tracker.distanceFromKm(valueKm, unit));
    if (valueKm === null) {
      delete input.dataset.distanceInput;
      delete input.dataset.distanceUnit;
      delete input.dataset.distanceKm;
    } else {
      input.dataset.distanceInput = input.value;
      input.dataset.distanceUnit = unit;
      input.dataset.distanceKm = String(valueKm);
    }
  }

  let formUnit = 'km';

  function configureDistanceUnits(previous, next) {
    formUnit = next;
    const workout = $('#workout-form');
    const inputs = [workout.elements.plannedDistance, workout.elements.actualDistance,
      $('#race-form').elements.distance, $('#ultra-distance')];
    inputs.forEach(input => {
      const value = readDistance(input, previous);
      writeDistance(input, value, next);
    });
    inputs.slice(0, 3).forEach(input => {
      input.max = inputNumber(Tracker.distanceFromKm(10000, next));
    });
    const ultra = $('#ultra-distance');
    ultra.min = inputNumber(Tracker.distanceFromKm(50, next));
    ultra.max = inputNumber(Tracker.distanceFromKm(100, next));
    $('#ultra-distance-hint').textContent = `(${format(Tracker.distanceFromKm(50, next))}–${format(Tracker.distanceFromKm(100, next))} ${next}; ${format(Tracker.distanceFromKm(90, next))} ${next} is Comrades-inspired)`;
    document.querySelectorAll('[data-distance-unit]').forEach(label => { label.textContent = `(${next})`; });
    document.querySelectorAll('[data-distance-unit-plain]').forEach(label => { label.textContent = next; });
  }

  function planText(text) {
    return text.replace(/(\d+(?:\.\d+)?)(?:–(\d+(?:\.\d+)?))? km/g, (_, first, last) =>
      `${displayDistance(Number(first))}${last ? `–${displayDistance(Number(last))}` : ''} ${distanceUnit()}`);
  }

  function applyMeasurementDefaults() {
    const form = $('#measurement-form');
    const imperial = settings().measurementSystem === 'imperial';
    ['heightUnit', 'chestUnit', 'waistUnit'].forEach(name => { form.elements[name].value = imperial ? 'in' : 'cm'; });
    form.elements.weightUnit.value = imperial ? 'lb' : 'kg';
    form.elements.shoeSizeUnit.value = imperial ? 'US' : 'EU';
  }

  // Picks up data written by another tab, discarding edits that were based on the older copy.
  function reloadStored() {
    loadStored();
    configureDistanceUnits(formUnit, distanceUnit());
    if (editingWorkout) resetWorkout();
    if (editingRace) resetRace();
    if (editingProfileId) resetProfileForm();
    if (editingMeasurementId) resetMeasurementForm();
    render();
  }

  function save() {
    try {
      if (!storageAvailable) throw new Error('Storage unavailable');
      if (localStorage.getItem(key) !== storedText) {
        reloadStored();
        notify('Your data changed in another tab, so this change was not saved. Please make it again.');
        return false;
      }
      const text = JSON.stringify(state);
      localStorage.setItem(key, text);
      storedText = text;
      savedState = structuredClone(state);
      render();
      dataSafety.backup();
      return true;
    } catch {
      state = structuredClone(savedState);
      configureDistanceUnits(formUnit, distanceUnit());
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
      .filter(entry => entry.date >= dates[0] && entry.date <= dates[dates.length - 1]
        && (!filter || (entry.kind === 'race' ? Tracker.raceParticipants(entry).includes(filter) : entry.profileId === filter)))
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
          const participants = Tracker.raceParticipants(entry)
            .map(profileId => state.profiles.find(item => item.id === profileId)?.name)
            .filter(Boolean)
            .join(', ') || 'Unknown runner';
          return `<div class="calendar-event race"><button type="button" class="calendar-event-main" data-action="edit-race" data-id="${escape(entry.id)}" aria-label="Edit race ${escape(entry.name)}"><span class="event-label">RACE${entry.startTime ? ` · ${escape(entry.startTime)}` : ''}</span><strong>${escape(entry.name)}</strong><small>${distanceText(entry.distance)} · ${escape(participants)}</small></button><button type="button" class="event-delete" data-action="delete-race" data-id="${escape(entry.id)}" aria-label="Delete race ${escape(entry.name)}" title="Delete race">×</button></div>`;
        }

        const hasActual = entry.actualDistance !== null && entry.actualDistance !== undefined
          || entry.actualMinutes !== null && entry.actualMinutes !== undefined;
        const missed = date < today && !hasActual;
        const upcoming = date > today && !hasActual;
        const status = missed ? 'missed' : hasActual ? 'complete' : upcoming ? 'upcoming' : 'workout';
        const statusLabel = missed ? 'MISSED' : hasActual ? 'ACTUAL LOGGED' : upcoming ? 'UPCOMING' : 'TRAINING';
        const plan = [
          entry.plannedDistance === null || entry.plannedDistance === undefined ? null : distanceText(entry.plannedDistance),
          entry.plannedMinutes === null || entry.plannedMinutes === undefined ? null : `${format(entry.plannedMinutes)} min`
        ].filter(Boolean).join(' · ') || '—';
        const actual = [
          entry.actualDistance === null || entry.actualDistance === undefined ? null : distanceText(entry.actualDistance),
          entry.actualMinutes === null || entry.actualMinutes === undefined ? null : `${format(entry.actualMinutes)} min`
        ].filter(Boolean).join(' · ') || '—';
        return `<div class="calendar-event ${status}"><button type="button" class="calendar-event-main" data-action="edit-workout" data-id="${escape(entry.id)}" aria-label="Edit training ${escape(entry.name)}"><span class="event-label">${statusLabel}${entry.startTime ? ` · ${escape(entry.startTime)}` : ''}</span><strong>${escape(entry.name)}</strong><small>Plan ${plan}</small><small>${escape(profile ? profile.name : 'Unknown runner')} · Actual ${actual}</small></button><button type="button" class="event-delete" data-action="delete-workout" data-id="${escape(entry.id)}" aria-label="Delete training ${escape(entry.name)}" title="Delete training">×</button></div>`;
      }).join('');
      return `<section class="${classes.join(' ')}" role="gridcell" aria-selected="${date === selectedDate}"><button type="button" class="day-select" data-action="select-date" data-date="${date}" aria-label="Select ${escape(displayDate(date))}" aria-pressed="${date === selectedDate}"><span>${current.getDate()}</span></button><div class="day-events">${eventMarkup}</div></section>`;
    }).join('');
  }

  function renderReminders() {
    const panel = $('#reminders');
    const list = $('#reminders-list');
    if (!settings().remindersEnabled) {
      panel.hidden = true;
      return;
    }
    try {
      const events = [
        ...state.workouts.map(workout => ({ ...workout, kind: 'Training', participants: [workout.profileId] })),
        ...state.races.map(race => ({ ...race, kind: 'Race', participants: Tracker.raceParticipants(race) }))
      ];
      const due = Tracker.dueReminders(events, new Date(), settings().reminderMinutes);
      panel.hidden = due.length === 0;
      const content = `<ul>${due.map(event => {
        const names = event.participants.map(profileId => state.profiles.find(profile => profile.id === profileId)?.name)
          .filter(Boolean).join(', ') || 'Unknown runner';
        const time = event.startTime || '09:00 (all-day reference)';
        return `<li>${escape(event.kind)}: ${escape(event.name)} · ${escape(names)} · ${escape(displayDate(event.date))}, ${escape(time)}</li>`;
      }).join('')}</ul>`;
      if (list.innerHTML !== content) list.innerHTML = content;
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      panel.hidden = false;
      list.textContent = `Could not display reminders: ${error.message}`;
    }
  }

  function renderComparison(profileId) {
    const now = dateString(new Date());
    const period = $('#comparison-period');
    const days = Number(period.value);
    const periodName = period.options[period.selectedIndex].text.toLowerCase();
    const from = days ? shiftDate(now, 1 - days) : '';
    const workouts = state.workouts.filter(workout => !profileId || workout.profileId === profileId);
    const stats = Tracker.planComparison(workouts, from, now);
    const percent = (part, whole) => whole ? `${Math.round(part / whole * 100)}%` : '—';
    const signed = value => {
      const rounded = Math.round(Tracker.distanceFromKm(value, distanceUnit()) * 100) / 100;
      return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${format(Math.abs(rounded))} ${distanceUnit()}`;
    };
    const card = (title, value, detail) => `<article class="metric"><span>${title}</span><strong>${value}</strong><small>${escape(detail)}</small></article>`;

    let distanceDetail = `${distanceText(stats.actualDistance)} run of ${distanceText(stats.plannedDistance)} planned (${signed(stats.actualDistance - stats.plannedDistance)})`;
    if (stats.extraDistance) distanceDetail += `, including ${distanceText(stats.extraDistance)} with no planned distance`;
    let completionDetail = `${stats.completed} of ${stats.due} planned ${stats.due === 1 ? 'session' : 'sessions'} logged`;
    if (days) {
      const before = shiftDate(from, -1);
      const previous = Tracker.planComparison(workouts.filter(workout => workout.date <= before), shiftDate(from, -days), now);
      if (previous.due) completionDetail += `; previous period ${percent(previous.completed, previous.due)}`;
    }
    const compared = stats.onTarget + stats.short + stats.over;
    let paceDetail = 'Needs planned and actual distance and time on a session';
    if (stats.paceSessions) {
      const difference = Math.round((stats.actualPace - stats.plannedPace) * 60 / Tracker.distanceFromKm(1, distanceUnit()));
      paceDetail = `Planned ${displayPace(stats.plannedPace)}; ${difference ? `${Math.abs(difference)} sec ${difference < 0 ? 'faster' : 'slower'}` : 'matching'} across ${stats.paceSessions} ${stats.paceSessions === 1 ? 'session' : 'sessions'}`;
    }
    $('#comparison-metrics').innerHTML = [
      card('DISTANCE VS PLAN', percent(stats.actualDistance, stats.plannedDistance), distanceDetail),
      card('SESSIONS COMPLETED', percent(stats.completed, stats.due), completionDetail),
      card('ON TARGET', percent(stats.onTarget, compared), `${stats.onTarget} within 10% of planned distance, ${stats.short} short, ${stats.over} over`),
      card('MISSED', stats.missed, `${stats.unplanned} unplanned ${stats.unplanned === 1 ? 'run' : 'runs'} logged`),
      card('TIME VS PLAN', percent(stats.actualMinutes, stats.plannedMinutes), stats.plannedMinutes
        ? `${format(stats.actualMinutes)} min run of ${format(stats.plannedMinutes)} min planned`
        : 'No planned time on sessions in this period'),
      card('ACTUAL PACE', displayPace(stats.actualPace), paceDetail)
    ].join('');

    const table = (caption, headings, rows, empty) => rows.length
      ? `<div class="table-scroll"><table class="comparison-table"><caption>${escape(caption)}</caption><thead><tr>${headings.map(heading => `<th scope="col">${heading}</th>`).join('')}</tr></thead><tbody>${rows.map(cells => `<tr><th scope="row">${cells[0]}</th>${cells.slice(1).map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : `<p class="measurement-empty">${escape(empty)}</p>`;
    const totalCells = item => [
      distanceText(item.plannedDistance), distanceText(item.actualDistance), signed(item.actualDistance - item.plannedDistance),
      percent(item.actualDistance, item.plannedDistance), `${item.completed} / ${item.due}`
    ];
    const totalHeadings = ['Planned', 'Actual', 'Difference', '% of plan', 'Sessions'];

    const weekday = (new Date(`${now}T12:00:00`).getDay() + 6) % 7;
    const weeks = Array.from({ length: 8 }, (_, index) => {
      const start = shiftDate(now, -weekday - 7 * index);
      const end = shiftDate(start, 6);
      const item = Tracker.planComparison(workouts.filter(workout => workout.date <= end), start, now);
      const label = new Date(`${start}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      return item.due || item.unplanned ? [escape(`${label}${index ? '' : ' (so far)'}`), ...totalCells(item)] : null;
    }).filter(Boolean);
    $('#comparison-weeks').innerHTML = table('Week by week (last 8 weeks, starting Monday)', ['Week of', ...totalHeadings], weeks, 'No sessions due or logged in the last 8 weeks.');

    const runners = profileId ? [] : state.profiles.map(profile => {
      const item = Tracker.planComparison(state.workouts.filter(workout => workout.profileId === profile.id), from, now);
      return [escape(profile.name), ...totalCells(item), item.missed];
    });
    $('#comparison-runners').innerHTML = runners.length > 1
      ? table(`Runner comparison (${periodName})`, ['Runner', ...totalHeadings, 'Missed'], runners, '') : '';

    const labels = { completed: 'Completed', missed: 'Missed', unplanned: 'Unplanned', short: 'Short', over: 'Over', 'on-target': 'On target' };
    const sessions = workouts.filter(workout => workout.date >= from && Tracker.sessionStatus(workout, now))
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10)
      .map(workout => {
        const status = Tracker.sessionStatus(workout, now);
        const planned = Tracker.number(workout.plannedDistance);
        const actual = Tracker.number(workout.actualDistance);
        const outcome = status === 'completed' && Tracker.distanceOutcome(planned, actual) || status;
        const runner = state.profiles.find(profile => profile.id === workout.profileId);
        return [
          `${escape(workout.name)}<small>${escape(displayDate(workout.date))}${profileId ? '' : ` · ${escape(runner ? runner.name : 'Unknown runner')}`}</small>`,
          planned === null ? '—' : distanceText(planned),
          actual === null ? '—' : distanceText(actual),
          planned === null || actual === null ? '—' : signed(actual - planned),
          `<span class="outcome outcome-${outcome}">${labels[outcome]}</span>`
        ];
      });
    $('#comparison-sessions').innerHTML = table(`Latest sessions (${periodName}, up to 10)`, ['Session', 'Planned', 'Actual', 'Difference', 'Result'], sessions, 'No sessions due or logged in this period.');
  }

  function renderDashboard() {
    const selectedProfile = $('#dashboard-profile-filter').value;
    renderComparison(selectedProfile);
    const currentMonth = new Date(`${today}T12:00:00`);
    const monthDates = Array.from({ length: 12 }, (_, index) => new Date(
      currentMonth.getFullYear(),
      currentMonth.getMonth() - 11 + index,
      1
    ));
    const monthKeys = monthDates.map(date => dateString(date).slice(0, 7));
    const workouts = state.workouts.filter(workout => !selectedProfile || workout.profileId === selectedProfile);
    const performance = Tracker.raceStats(state.races, selectedProfile, today);
    $('#metric-training-pace').textContent = displayPace(Tracker.averageTrainingPace(workouts));
    $('#metric-race-events').textContent = performance.races;
    $('#metric-upcoming-races').textContent = performance.upcoming;
    $('#metric-race-finishes').textContent = performance.finishes;
    $('#metric-race-distance').textContent = distanceText(performance.distance);
    $('#metric-race-pace').textContent = displayPace(performance.pace);
    $('#race-best-times').innerHTML = performance.best.length ? performance.best.map(result => {
      const runner = state.profiles.find(profile => profile.id === result.profileId);
      return `<div class="race-best-row"><strong>${distanceText(result.distance)} · ${Tracker.formatFinishTime(result.seconds)}</strong><span>${escape(runner ? runner.name : 'Unknown runner')} · ${escape(result.raceName)} · ${escape(displayDate(result.date))}</span></div>`;
    }).join('') : '<p class="measurement-empty">No finish times recorded yet. Edit a race in the calendar to add results.</p>';
    renderCoaching(selectedProfile);
    const mileage = Tracker.monthlyMileage(workouts, monthKeys);
    const maxDistance = Math.max(0, ...mileage.map(month => Math.max(month.planned, month.actual))) || 1;
    const actualTotal = mileage.reduce((sum, month) => sum + month.actual, 0);
    const profileName = state.profiles.find(profile => profile.id === selectedProfile)?.name;
    $('#mileage-summary').textContent = `${distanceText(actualTotal)} actual distance logged in the last 12 months${profileName ? ` for ${profileName}` : ' across all runners'}.`;
    $('#actual-mileage-chart').innerHTML = mileage.map((month, index) => {
      const monthLabel = monthDates[index].toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
      const plannedWidth = Math.min(100, (month.planned / maxDistance) * 100);
      const actualWidth = Math.min(100, (month.actual / maxDistance) * 100);
      return `<div class="month-bar-row"><span class="month-bar-label">${escape(monthLabel)}</span><div class="month-bar-pair"><div class="bar-track" aria-label="${distanceText(month.planned)} planned"><span class="planned-bar" style="width:${plannedWidth}%"></span></div><div class="bar-track" aria-label="${distanceText(month.actual)} actual"><span class="actual-bar" style="width:${actualWidth}%"></span></div></div><span class="month-bar-values"><strong>${distanceText(month.actual)}</strong><small>Plan ${distanceText(month.planned)}</small></span></div>`;
    }).join('');
  }

  function renderCoaching(profileId) {
    const tips = [];
    if (!profileId) {
      tips.push('Select a runner above to see observations from their logged workouts.');
    } else {
      const { recent, previous, goal } = Tracker.coachingSummary(state.workouts, profileId, dateString(new Date()));
      if (!recent.workouts) {
        tips.push('No actual training logged in the last seven days. Log completed workouts to see a recent summary.');
      } else {
        tips.push(`Last seven days: ${recent.workouts} logged ${recent.workouts === 1 ? 'workout' : 'workouts'}, ${distanceText(recent.distance)} recorded distance${recent.pace === null ? '' : `, and ${displayPace(recent.pace)} average pace from ${recent.timedWorkouts} with distance and time`}.`);
        if (recent.timedWorkouts < recent.workouts) {
          tips.push('Some recent workouts lack a positive distance or time. Add both to include them in pace calculations.');
        }
      }
      if (previous.workouts) {
        tips.push(`Previous seven days: ${previous.workouts} logged ${previous.workouts === 1 ? 'workout' : 'workouts'} and ${distanceText(previous.distance)} recorded distance.`);
        if (previous.distance > 0 && recent.distance > previous.distance * 1.2) {
          tips.push('Recorded distance is more than 20% higher than the preceding week. Consider recovery and avoid adding extra training solely to meet a target.');
        }
      }
      if (goal) {
        tips.push(`Nearest saved plan goal: ${Tracker.formatFinishTime(goal.seconds)} for ${distanceText(goal.distance)} on ${displayDate(goal.date)} (${displayPace(goal.seconds / 60 / goal.distance)} race pace). Training pace and race pace serve different purposes; this is not a readiness prediction.`);
      }
      tips.push('Keep easy runs conversational and allow recovery. During a taper, prioritize rest over adding extra sessions.');
    }
    tips.push('Optional cross-training: gentle walking, easy cycling, or swimming on a non-running day instead of adding extra load. Rest instead if tired or during pre-race recovery.');
    $('#coaching-tips').innerHTML = `<ul>${tips.map(tip => `<li>${escape(tip)}</li>`).join('')}</ul>`;
  }

  function renderWorkoutGoal() {
    const workout = editingWorkout && state.workouts.find(item => item.id === editingWorkout.id);
    const pace = workout && Number.isSafeInteger(workout.goalFinishSeconds) && workout.goalFinishSeconds > 0
      && Tracker.number(workout.goalRaceDistanceKm) > 0
      ? workout.goalFinishSeconds / 60 / workout.goalRaceDistanceKm : null;
    const hint = $('#workout-goal-pace');
    hint.hidden = pace === null;
    hint.textContent = pace === null ? '' : `Plan race-pace reference: ${displayPace(pace)} (${Tracker.formatFinishTime(workout.goalFinishSeconds)} goal). Easy and recovery runs should remain comfortable.`;
  }

  function syncRaceResultInputs() {
    const selected = new Set(Array.from(
      document.querySelectorAll('#race-participant-list input[name="profileIds"]:checked'),
      input => input.value
    ));
    $('#race-result-list').innerHTML = state.profiles.filter(profile => selected.has(profile.id))
      .map(profile => `<label>Finish time for ${escape(profile.name)}<input type="text" data-finish-profile-id="${escape(profile.id)}" value="${escape(raceResultDraft.get(profile.id) || '')}" maxlength="9" placeholder="h:mm:ss"></label>`)
      .join('');
  }

  function renderRunnerTab() {
    if (!state.profiles.some(profile => profile.id === selectedProfileId)) {
      selectedProfileId = state.profiles[0]?.id || null;
    }

    $('#runner-count').textContent = state.profiles.length;
    $('#profiles').innerHTML = state.profiles.length ? state.profiles.map(profile => `
      <div class="profile-item${profile.id === selectedProfileId ? ' selected' : ''}">
        <span class="avatar">${escape(profile.name.trim().charAt(0).toUpperCase())}</span>
        <div class="profile-info"><strong>${escape(profile.name)}</strong><small>${escape(profile.gender || 'Gender not set')}</small>${profile.email ? `<a href="mailto:${encodeURIComponent(profile.email)}">${escape(profile.email)}</a>` : ''}</div>
        <div class="profile-actions">
          <button type="button" data-action="select-runner" data-id="${escape(profile.id)}">Measurements &amp; training</button>
          <button type="button" data-action="edit-profile" data-id="${escape(profile.id)}">Edit</button>
          <button type="button" data-action="delete-profile" data-id="${escape(profile.id)}" aria-label="Delete ${escape(profile.name)}">Delete</button>
        </div>
      </div>`).join('') : '<p class="empty-small">Add a runner to get started.</p>';

    const profile = state.profiles.find(item => item.id === selectedProfileId);
    renderScheduledTraining(profile);
    $('#measurement-panel').hidden = !profile;
    $('#measurement-form').hidden = !profile;
    if (!profile) {
      $('#measurement-title').textContent = 'Choose a runner';
      $('#measurement-history').innerHTML = '<p class="measurement-empty">Create a runner profile to start recording measurements.</p>';
      return;
    }

    if (!editingMeasurementId && !$('#measurement-form').elements.date.value) {
      $('#measurement-form').elements.date.value = today;
    }
    $('#measurement-title').textContent = `${profile.name} · Measurements`;
    const measurements = Array.isArray(profile.measurements) ? [...profile.measurements] : [];
    measurements.sort((a, b) => b.date.localeCompare(a.date));
    $('#measurement-history').innerHTML = measurements.length ? measurements.map(measurement => {
      const values = [];
      if (measurement.age !== null && measurement.age !== undefined) values.push(`Age ${format(measurement.age)} yr`);
      if (measurement.height) values.push(`Height ${format(measurement.height.value)} ${measurement.height.unit}`);
      if (measurement.weight) values.push(`Weight ${format(measurement.weight.value)} ${measurement.weight.unit}`);
      if (measurement.bodyFat !== null && measurement.bodyFat !== undefined) values.push(`Body fat ${format(measurement.bodyFat)}%`);
      if (measurement.chest) values.push(`Chest ${format(measurement.chest.value)} ${measurement.chest.unit}`);
      if (measurement.waist) values.push(`Waist ${format(measurement.waist.value)} ${measurement.waist.unit}`);
      if (measurement.shoeSize) values.push(`Shoe size ${format(measurement.shoeSize.value)} ${measurement.shoeSize.unit}`);
      return `<article class="measurement-record"><div class="measurement-record-header"><strong>${escape(displayDate(measurement.date))}</strong><div class="measurement-record-actions"><button type="button" data-action="edit-measurement" data-id="${escape(measurement.id)}">Edit</button><button type="button" data-action="delete-measurement" data-id="${escape(measurement.id)}">Delete</button></div></div><div class="measurement-values">${values.map(value => `<span class="measurement-value">${escape(value)}</span>`).join('') || '<span class="measurement-value">No dimensions recorded</span>'}</div></article>`;
    }).join('') : '<p class="measurement-empty">No measurements recorded yet.</p>';
  }

  function renderScheduledTraining(profile) {
    $('#scheduled-training-panel').hidden = !profile;
    if (!profile) return;
    $('#scheduled-training-title').textContent = `${profile.name} · Scheduled training`;
    const groups = Tracker.scheduledTrainingGroups(state.workouts, profile.id, dateString(new Date()));
    $('#scheduled-training-list').innerHTML = groups.length ? groups.map(group => {
      const first = group.workouts[0];
      const last = group.workouts[group.workouts.length - 1];
      const plan = TrainingPlans.getPlans().find(item => item.id === first.trainingPlanId);
      const label = group.kind === 'series' ? `Recurring: ${first.name}` : `Plan: ${plan ? planText(plan.label) : first.trainingPlanId}`;
      const range = first.date === last.date ? displayDate(first.date) : `${displayDate(first.date)} – ${displayDate(last.date)}`;
      const legacy = group.kind === 'legacy-plan' ? '<small>Older imports of this plan are grouped together.</small>' : '';
      return `<article class="scheduled-training-record"><div><strong>${escape(label)}</strong><small>${group.workouts.length} unlogged ${group.workouts.length === 1 ? 'session' : 'sessions'} · ${escape(range)}</small>${first.trainingPlanRaceDate ? `<small>Race day: ${escape(displayDate(first.trainingPlanRaceDate))}</small>` : ''}${legacy}</div><button type="button" class="button button-plain" data-action="remove-scheduled-training" data-kind="${escape(group.kind)}" data-id="${escape(group.id)}" aria-label="Remove upcoming sessions for ${escape(label)}">Remove upcoming</button></article>`;
    }).join('') : '<p class="measurement-empty">No upcoming unlogged plan or recurring sessions.</p>';
  }

  function renderAssignedPlans() {
    const now = dateString(new Date());
    const plans = TrainingPlans.getPlans();
    const groups = state.profiles.flatMap(profile => {
      const upcoming = Tracker.scheduledTrainingGroups(state.workouts, profile.id, now);
      return Tracker.scheduledTrainingGroups(state.workouts, profile.id)
        .filter(group => group.kind !== 'series')
        .map(group => ({ profile, group, upcoming: upcoming.find(item => item.kind === group.kind && item.id === group.id) }));
    });
    $('#assigned-plans-list').innerHTML = groups.length ? groups.map(({ profile, group, upcoming }) => {
      const first = group.workouts[0];
      const last = group.workouts[group.workouts.length - 1];
      const plan = plans.find(item => item.id === first.trainingPlanId);
      const label = plan ? planText(plan.label) : first.trainingPlanId;
      const range = first.date === last.date ? displayDate(first.date) : `${displayDate(first.date)} – ${displayDate(last.date)}`;
      const legacy = group.kind === 'legacy-plan' ? '<small>Older imports of this plan for this runner are grouped together.</small>' : '';
      const attrs = `data-profile-id="${escape(profile.id)}" data-kind="${escape(group.kind)}" data-id="${escape(group.id)}"`;
      return `<article class="scheduled-training-record"><div><strong>${escape(profile.name)} · ${escape(label)}</strong><small>${group.workouts.length} ${group.workouts.length === 1 ? 'session' : 'sessions'} · ${escape(range)}</small>${first.trainingPlanRaceDate ? `<small>Race day: ${escape(displayDate(first.trainingPlanRaceDate))}</small>` : ''}${legacy}</div><div class="assigned-plan-actions">${upcoming ? `<button type="button" class="button button-plain" data-action="remove-plan-training" data-scope="upcoming" ${attrs} aria-label="Remove upcoming sessions for ${escape(profile.name)} · ${escape(label)} · ${escape(range)}">Remove upcoming (${upcoming.workouts.length})</button>` : ''}<button type="button" class="button button-plain" data-action="remove-plan-training" data-scope="all" ${attrs} aria-label="Delete all sessions for ${escape(profile.name)} · ${escape(label)} · ${escape(range)}">Delete all sessions</button></div></article>`;
    }).join('') : '<p class="measurement-empty">No training plans have been imported.</p>';
  }

  function removeWorkoutGroup(group, message) {
    const removedIds = new Set(group.workouts.map(workout => workout.id));
    state.workouts = state.workouts.filter(workout => !removedIds.has(workout.id));
    if (save()) {
      if (editingWorkout && removedIds.has(editingWorkout.id)) resetWorkout();
      notify(message);
    }
  }

  function shiftDate(value, days) {
    const date = new Date(`${value}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  function planSchedule(form) {
    const profileId = form.elements.profileId.value;
    const weekdays = Array.from(form.querySelectorAll('input[name="planWeekdays"]:checked'), input => Number(input.value));
    const raceDates = state.races.filter(race => Tracker.raceParticipants(race).includes(profileId)).map(race => race.date);
    return TrainingPlans.createSchedule(form.elements.planId.value, form.elements.raceDate.value, profileId,
      readDistance(form.elements.ultraDistance, distanceUnit()), Tracker.parseFinishTime(form.elements.goalTime.value),
      { weekdays, raceDates });
  }

  function confirmPlanRaceConflicts(race) {
    const conflicts = Tracker.planRaceConflicts(state.workouts, race, dateString(new Date()));
    if (conflicts.removable.length && !confirm(`This race conflicts with ${conflicts.removable.length} unlogged training plan ${conflicts.removable.length === 1 ? 'session' : 'sessions'}. Remove them and save the race? Logged training will be kept. Skipped sessions will not be restored if the race moves or is deleted.`)) return null;
    return conflicts;
  }

  function raceConflictMessage(conflicts) {
    const details = [];
    if (conflicts.removable.length) details.push(`${conflicts.removable.length} conflicting unlogged plan ${conflicts.removable.length === 1 ? 'session removed' : 'sessions removed'}`);
    if (conflicts.loggedCount) details.push(`${conflicts.loggedCount} logged ${conflicts.loggedCount === 1 ? 'session kept' : 'sessions kept'} on race day`);
    return details.length ? ` ${details.join('; ')}.` : '';
  }

  function renderTrainingGuide() {
    const planSelect = $('#training-plan-select');
    const profileSelect = $('#plan-profile-select');
    const currentProfile = profileSelect.value;
    if (!planSelect.options.length) {
      planSelect.innerHTML = TrainingPlans.getPlans()
        .map(plan => `<option value="${escape(plan.id)}">${escape(plan.label)}</option>`)
        .join('');
    }
    TrainingPlans.getPlans().forEach((plan, index) => {
      planSelect.options[index].textContent = planText(plan.label);
    });

    const profileOptions = state.profiles
      .map(profile => `<option value="${escape(profile.id)}">${escape(profile.name)}</option>`)
      .join('');
    profileSelect.innerHTML = '<option value="">Select a runner</option>' + profileOptions;
    if (state.profiles.some(profile => profile.id === currentProfile)) profileSelect.value = currentProfile;

    const planId = planSelect.value;
    const raceDateInput = $('#plan-race-date');
    const ultraField = $('#ultra-distance-field');
    const ultraInput = $('#ultra-distance');
    const importButton = $('#import-training-plan');
    const preview = $('#training-plan-preview');
    const ultraDistance = readDistance(ultraInput, distanceUnit());
    let plan;
    try {
      plan = TrainingPlans.getPlan(planId, ultraDistance);
    } catch (error) {
      ultraField.hidden = planId.indexOf('ultra-') !== 0;
      importButton.disabled = true;
      const message = planId.indexOf('ultra-') === 0
        ? `Choose an ultra distance between ${distanceText(50)} and ${distanceText(100)}.`
        : error.message;
      preview.innerHTML = `<p>${escape(message)}</p>`;
      return;
    }

    ultraField.hidden = plan.target !== 'ultra';
    ultraInput.required = plan.target === 'ultra';
    $('#plan-weekdays-hint').textContent = `Choose exactly ${plan.runsPerWeek} days. These are saved for the runner when the plan is imported.`;
    const minimumRaceDate = shiftDate(today, plan.weeks * 7 + 1);
    raceDateInput.min = minimumRaceDate;
    const profileId = profileSelect.value;
    const profile = state.profiles.find(item => item.id === profileId);
    const raceDate = raceDateInput.value;
    const distanceLabel = distanceText(plan.targetDistance);
    const label = planText(plan.label);
    const description = planText(plan.description);

    if (!profile || !raceDate) {
      preview.innerHTML = `<h3>${escape(label)} · ${distanceLabel}</h3><p>${plan.weeks} weeks · ${plan.runsPerWeek} runs per week · ${escape(description)}</p><p>Select a runner, ${plan.runsPerWeek} running days, and a race date at least ${plan.weeks} weeks away to preview the schedule.</p>`;
      importButton.disabled = true;
      return;
    }

    try {
      const goalSeconds = Tracker.parseFinishTime($('#plan-goal-time').value);
      const { workouts, skippedRaceWorkouts } = planSchedule($('#training-plan-form'));
      if (raceDate < minimumRaceDate) {
        throw new RangeError('Choose a race date far enough away for the full plan to start in the future.');
      }
      if (!workouts.length) throw new RangeError('No workouts remain after skipping race days.');
      const longRuns = workouts.filter(workout => workout.name.indexOf('Long run') === 0);
      const longestRun = Math.max(0, ...longRuns.map(workout => workout.plannedDistance));
      const goalText = goalSeconds === null ? 'No finish-time goal set.' : `Goal race pace: ${displayPace(goalSeconds / 60 / plan.targetDistance)} for a ${Tracker.formatFinishTime(goalSeconds)} finish. This is a race reference, not a target for every workout.`;
      preview.innerHTML = `<h3>${escape(label)} · ${distanceLabel}</h3><p>${plan.weeks} weeks · ${plan.runsPerWeek} preferred days per week · ${workouts.length} planned sessions for ${escape(profile.name)}.</p><p>Schedule: ${escape(displayDate(workouts[0].date))} to ${escape(displayDate(workouts[workouts.length - 1].date))}. Longest planned run: ${distanceText(longestRun)}. Race day: ${escape(displayDate(raceDate))}.</p><p>${skippedRaceWorkouts} ${skippedRaceWorkouts === 1 ? 'session skipped' : 'sessions skipped'} because of existing races; skipped sessions are not moved.</p><p>${plan.taperWeeks}-week taper starts ${escape(displayDate(shiftDate(raceDate, -7 * plan.taperWeeks)))}. No workout is scheduled on ${escape(displayDate(shiftDate(raceDate, -1)))}; other unscheduled days allow recovery.</p><p>${escape(goalText)}</p><p>${escape(description)}</p>`;
      importButton.disabled = false;
    } catch (error) {
      preview.innerHTML = `<h3>${escape(label)} · ${distanceLabel}</h3><p>${escape(error.message)}</p>`;
      importButton.disabled = true;
    }
  }

  // A tab can stay open for days, so the date captured at load goes stale.
  function refreshToday() {
    const now = dateString(new Date());
    if (now === today) return;
    const previous = today;
    today = now;
    if (selectedDate === previous) {
      selectedDate = now;
      displayedMonth = new Date(`${now.slice(0, 7)}-01T12:00:00`);
    }
    const measurementDate = $('#measurement-form').elements.date;
    if (!measurementFormDirty && !editingMeasurementId && measurementDate.value === previous) measurementDate.value = now;
        const note = $('#journal-form').elements;
        if (!editingJournalId && !note.text.value && note.date.value === previous) note.date.value = now;
    render();
  }

  let editingJournalId = null;

  function resetJournalForm() {
    editingJournalId = null;
    const form = $('#journal-form');
    form.reset();
    form.elements.date.value = today;
    $('#journal-submit').textContent = 'Save note';
    $('#cancel-journal-edit').hidden = true;
  }

  function journalRuns(entry) {
    const runs = state.workouts.filter(workout => workout.profileId === entry.profileId && workout.date === entry.date)
      .map(workout => {
        const values = [];
        if (workout.actualDistance > 0) values.push(distanceText(workout.actualDistance));
        if (workout.actualMinutes > 0) values.push(`${format(workout.actualMinutes)} min`);
        return `${workout.name} (${values.join(', ') || 'not logged'})`;
      });
    const races = state.races.filter(race => race.date === entry.date && Tracker.raceParticipants(race).includes(entry.profileId))
      .map(race => `${race.name} (race)`);
    return [...runs, ...races].join(' · ');
  }

  function renderJournal() {
    const filter = $('#journal-filter');
    const current = filter.value;
    filter.innerHTML = '<option value="">All runners</option>'
      + state.profiles.map(profile => `<option value="${escape(profile.id)}">${escape(profile.name)}</option>`).join('');
    filter.value = state.profiles.some(profile => profile.id === current) ? current : '';
    const entries = Tracker.journalEntries(state.journal, filter.value, $('#journal-search').value);
    $('#journal-list').innerHTML = entries.length ? entries.map(entry => {
      const name = state.profiles.find(profile => profile.id === entry.profileId)?.name || 'Unknown runner';
      const runs = journalRuns(entry);
      const label = escape(`note for ${name} on ${displayDate(entry.date)}`);
      return `<article class="journal-entry"><div class="journal-entry-header"><strong>${escape(displayDate(entry.date))} · ${escape(name)}</strong><div class="entry-actions"><button type="button" data-action="edit-journal" data-id="${escape(entry.id)}" aria-label="Edit ${label}">Edit</button><button type="button" data-action="delete-journal" data-id="${escape(entry.id)}" aria-label="Delete ${label}">Delete</button></div></div>${runs ? `<small>${escape(runs)}</small>` : ''}<p>${escape(entry.text)}</p></article>`;
    }).join('') : `<p class="measurement-empty">${state.journal?.length ? 'No notes match.' : 'No notes yet.'}</p>`;
  }

  function render() {
    const currentFilter = $('#profile-filter').value;
    const currentDashboardFilter = $('#dashboard-profile-filter').value;
    const selectedRaceParticipants = new Set(Array.from(
      document.querySelectorAll('#race-participant-list input[name="profileIds"]:checked'),
      input => input.value
    ));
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
    $('#race-participant-list').innerHTML = state.profiles.length
      ? state.profiles.map(profile => `<label class="participant-option"><input type="checkbox" name="profileIds" value="${escape(profile.id)}"><span>${escape(profile.name)}</span></label>`).join('')
      : '<p class="empty-small">Add a runner before planning a race.</p>';
    document.querySelectorAll('#race-participant-list input[name="profileIds"]').forEach(input => {
      input.checked = selectedRaceParticipants.has(input.value);
    });
    syncRaceResultInputs();

    const breakdown = Tracker.totals(state.profiles, state.workouts, state.races);
    $('#metric-runners').textContent = state.profiles.length;
    $('#metric-planned').textContent = displayDistance(breakdown.reduce((sum, item) => sum + item.planned, 0));
    $('#metric-actual').textContent = displayDistance(breakdown.reduce((sum, item) => sum + item.actual, 0));
    $('#metric-races').textContent = state.races.length;
    $('#breakdown').innerHTML = breakdown.length ? `<div class="breakdown-header"><span>RUNNER</span><span>PLANNED</span><span>ACTUAL</span><span>RACES</span></div>` + breakdown.map(item => `
      <div class="breakdown-row"><span><span class="avatar">${escape(item.profile.name.trim().charAt(0).toUpperCase())}</span> <strong>${escape(item.profile.name)}</strong></span><span>${distanceText(item.planned)}</span><span>${distanceText(item.actual)}</span><span>${item.races}</span></div>`).join('') : '<div class="empty-state compact">Your runners’ progress will show up here.</div>';
    $('#settings-form').elements.distanceUnit.value = settings().distanceUnit;
    $('#settings-form').elements.measurementSystem.value = settings().measurementSystem;
    $('#settings-form').elements.remindersEnabled.checked = settings().remindersEnabled === true;
    $('#settings-form').elements.reminderMinutes.value = settings().reminderMinutes ?? 60;
    renderRunnerTab();
    renderDashboard();
    renderCalendar();
    renderReminders();
    renderWorkoutGoal();
    renderTrainingGuide();
    renderAssignedPlans();
    renderJournal();
  }

  $('#journal-filter').addEventListener('change', renderJournal);
  $('#journal-search').addEventListener('input', renderJournal);
  $('#cancel-journal-edit').addEventListener('click', resetJournalForm);
  $('#journal-form').addEventListener('submit', event => {
    event.preventDefault();
    const { elements } = event.currentTarget;
    const profileId = elements.profileId.value;
    const date = elements.date.value;
    const text = elements.text.value.trim();
    if (!state.profiles.some(profile => profile.id === profileId) || !date || !text) {
      notify('Choose a runner and date, and write a note.');
      return;
    }
    const journal = state.journal || [];
    const editing = journal.some(entry => entry.id === editingJournalId);
    state.journal = editing
      ? journal.map(entry => entry.id === editingJournalId ? { ...entry, profileId, date, text } : entry)
      : [...journal, { id: id(), profileId, date, text }];
    if (save()) {
      resetJournalForm();
      elements.profileId.value = profileId;
      notify(editing ? 'Note updated.' : 'Note saved.');
    }
  });

  $('#dashboard-profile-filter').addEventListener('change', renderDashboard);
  $('#comparison-period').addEventListener('change', renderDashboard);
  $('#settings-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const previous = settings().distanceUnit;
    const next = form.elements.distanceUnit.value;
    const measurementSystem = form.elements.measurementSystem.value;
    const reminderMinutes = Number(form.elements.reminderMinutes.value);
    if (!['km', 'mi'].includes(next) || !['metric', 'imperial'].includes(measurementSystem)
      || !Number.isInteger(reminderMinutes) || reminderMinutes < 1 || reminderMinutes > 10080) {
      notify('Choose valid units and a reminder between 1 and 10080 minutes.');
      return;
    }
    configureDistanceUnits(previous, next);
    state.settings = { ...settings(), distanceUnit: next, measurementSystem, remindersEnabled: form.elements.remindersEnabled.checked, reminderMinutes };
    if (save()) {
      if (!measurementFormDirty && !editingMeasurementId) applyMeasurementDefaults();
      notify('Settings saved.');
    }
  });
  $('#plan-profile-select').addEventListener('change', event => {
    const profile = state.profiles.find(item => item.id === event.target.value);
    const weekdays = new Set(Array.isArray(profile?.trainingDays) ? profile.trainingDays : []);
    document.querySelectorAll('#plan-weekdays input').forEach(input => { input.checked = weekdays.has(Number(input.value)); });
  });
  $('#training-plan-form').addEventListener('input', renderTrainingGuide);
  $('#training-plan-form').addEventListener('change', renderTrainingGuide);
  $('#training-plan-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const profileId = form.elements.profileId.value;
    const raceDate = form.elements.raceDate.value;
    const profile = state.profiles.find(item => item.id === profileId);

    try {
      if (!profile) throw new RangeError('Choose a runner for this plan.');
      const { plan, workouts, skippedRaceWorkouts } = planSchedule(form);
      if (raceDate < shiftDate(today, plan.weeks * 7 + 1)) {
        throw new RangeError('Choose a race date far enough away for the full plan to start in the future.');
      }
      if (!workouts.length) throw new RangeError('No workouts remain after skipping race days.');

      const race = form.elements.includeRace.checked ? {
        id: id(), profileIds: [profileId], name: `${format(plan.targetDistance)} km goal race`, date: raceDate, distance: plan.targetDistance
      } : null;
      const conflicts = race ? confirmPlanRaceConflicts(race) : { removable: [], loggedCount: 0 };
      if (!conflicts) return;
      const removedIds = new Set(conflicts.removable.map(workout => workout.id));
      state.workouts = state.workouts.filter(workout => !removedIds.has(workout.id));

      const trainingPlanImportId = id();
      state.workouts.push(...workouts.map(workout => ({ ...workout, id: id(), trainingPlanImportId, trainingPlanRaceDate: raceDate })));
      if (race) state.races.push(race);
      const weekdays = Array.from(form.querySelectorAll('input[name="planWeekdays"]:checked'), input => Number(input.value));
      state.profiles = state.profiles.map(item => item.id === profileId ? { ...item, trainingDays: weekdays } : item);

      selectedDate = workouts[0].date;
      const firstWorkoutDate = new Date(`${selectedDate}T12:00:00`);
      displayedMonth = new Date(firstWorkoutDate.getFullYear(), firstWorkoutDate.getMonth(), 1);
      $('#profile-filter').value = profileId;
      if (save()) {
        if (editingWorkout && removedIds.has(editingWorkout.id)) resetWorkout();
        selectTab('calendar');
        notify(`Imported ${workouts.length} training sessions for ${profile.name}${race ? ', with a goal race' : ''}; ${skippedRaceWorkouts} skipped for existing races.${raceConflictMessage(conflicts)}`);
      }
    } catch (error) {
      notify(error.message || 'Could not import this training plan.');
    }
  });
  $('#profile-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = form.elements.name.value.trim();
    if (!name) {
      notify('Enter a runner name.');
      return;
    }
    const gender = form.elements.gender.value.trim();
    const email = form.elements.email.value.trim();
    if (editingProfileId) {
      state.profiles = state.profiles.map(profile => profile.id === editingProfileId
        ? { ...profile, name, gender, email }
        : profile);
    } else {
      const profileId = id();
      state.profiles.push({ id: profileId, name, gender, email, measurements: [] });
      selectedProfileId = profileId;
    }
    if (save()) {
      const wasEditing = Boolean(editingProfileId);
      resetProfileForm();
      notify(wasEditing ? `${name} updated.` : `${name} added.`);
    }
  });

  function resetProfileForm() {
    editingProfileId = null;
    $('#profile-form').reset();
    $('#profile-form-title').textContent = 'Add a runner';
    $('#profile-submit').textContent = 'Add runner';
    $('#cancel-profile-edit').hidden = true;
  }

  function resetMeasurementForm() {
    editingMeasurementId = null;
    editingMeasurementProfileId = null;
    measurementFormDirty = false;
    const form = $('#measurement-form');
    form.reset();
    form.elements.date.value = today;
    applyMeasurementDefaults();
    $('#measurement-submit').textContent = 'Save measurement';
    $('#cancel-measurement-edit').hidden = true;
  }

  function measurementDimension(form, field, unitField) {
    const value = Tracker.number(form.elements[field].value);
    return value === null ? null : { value, unit: form.elements[unitField].value };
  }

  $('#cancel-profile-edit').addEventListener('click', resetProfileForm);
  $('#cancel-measurement-edit').addEventListener('click', resetMeasurementForm);
  $('#measurement-form').addEventListener('input', () => {
    measurementFormDirty = true;
  });
  $('#measurement-form').addEventListener('change', () => {
    measurementFormDirty = true;
  });

  $('#measurement-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const profileId = editingMeasurementProfileId || selectedProfileId;
    const profile = state.profiles.find(item => item.id === profileId);
    if (!profile) {
      notify('Choose a runner before adding measurements.');
      return;
    }
    const measurement = {
      id: editingMeasurementId || id(),
      date: form.elements.date.value,
      age: Tracker.number(form.elements.age.value),
      height: measurementDimension(form, 'height', 'heightUnit'),
      weight: measurementDimension(form, 'weight', 'weightUnit'),
      bodyFat: Tracker.number(form.elements.bodyFat.value),
      chest: measurementDimension(form, 'chest', 'chestUnit'),
      waist: measurementDimension(form, 'waist', 'waistUnit'),
      shoeSize: measurementDimension(form, 'shoeSize', 'shoeSizeUnit')
    };
    if (!Object.keys(measurement).some(field => field !== 'id' && field !== 'date' && measurement[field] !== null)) {
      notify('Enter at least one measurement.');
      return;
    }
    state.profiles = state.profiles.map(item => item.id === profile.id
      ? Tracker.saveMeasurement(item, measurement)
      : item);
    if (save()) {
      resetMeasurementForm();
      notify('Measurement saved.');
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
    renderWorkoutGoal();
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
    raceResultDraft = new Map();
    syncRaceResultInputs();
    $('#race-form-title').textContent = 'Add a race';
    $('#race-submit').innerHTML = 'Add race <span>↗</span>';
    $('#cancel-race-edit').hidden = true;
  }

  $('#cancel-edit').addEventListener('click', resetWorkout);
  $('#cancel-race-edit').addEventListener('click', resetRace);
  $('#race-participant-list').addEventListener('change', syncRaceResultInputs);
  $('#race-result-list').addEventListener('input', event => {
    const input = event.target;
    if (input.dataset.finishProfileId) raceResultDraft.set(input.dataset.finishProfileId, input.value);
  });
  $('#workout-form').elements.repeat.addEventListener('change', syncRecurrenceControls);
  $('#workout-form').elements.repeatFrequency.addEventListener('change', syncRecurrenceControls);

  $('#workout-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const wasEditing = Boolean(editingWorkout);
    const name = form.elements.name.value.trim();
    if (!name || !state.profiles.some(profile => profile.id === form.elements.profileId.value)) return;
    try {
      Tracker.eventStart(form.elements.date.value, form.elements.startTime.value);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      notify(error.message);
      return;
    }
    const entry = {
      id: editingWorkout ? editingWorkout.id : id(), profileId: form.elements.profileId.value, name,
      date: form.elements.date.value,
      startTime: form.elements.startTime.value,
      plannedDistance: readDistance(form.elements.plannedDistance, distanceUnit()),
      actualDistance: readDistance(form.elements.actualDistance, distanceUnit()),
      plannedMinutes: Tracker.number(form.elements.plannedMinutes.value),
      actualMinutes: Tracker.number(form.elements.actualMinutes.value),
      notes: form.elements.notes.value.trim()
    };
    if (editingWorkout) {
      const updated = Tracker.updateWorkoutScope(state.workouts, editingWorkout.id, entry, editingWorkout.scope);
      try {
        updated.forEach((workout, index) => {
          if (workout !== state.workouts[index]) Tracker.eventStart(workout.date, workout.startTime);
        });
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        notify(error.message);
        return;
      }
      state.workouts = updated;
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
        dates.forEach(date => Tracker.eventStart(date, entry.startTime));
        const seriesId = id();
        state.workouts.push(...dates.map(date => ({ ...entry, id: id(), date, seriesId, scheduleGroupId: seriesId })));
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
    const profileIds = Array.from(form.querySelectorAll('input[name="profileIds"]:checked'), input => input.value);
    if (!name) {
      notify('Enter a race name.');
      return;
    }
    if (!profileIds.length || profileIds.some(profileId => !state.profiles.some(profile => profile.id === profileId))) {
      notify('Select at least one runner for the race.');
      return;
    }
    try {
      Tracker.eventStart(form.elements.date.value, form.elements.startTime.value);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      notify(error.message);
      return;
    }
    const finishTimes = {};
    for (const input of form.querySelectorAll('[data-finish-profile-id]')) {
      try {
        const seconds = Tracker.parseFinishTime(input.value);
        if (seconds !== null) finishTimes[input.dataset.finishProfileId] = seconds;
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        notify(error.message);
        input.focus();
        return;
      }
    }
    const entry = { id: editingRace || id(), profileIds, name, date: form.elements.date.value, startTime: form.elements.startTime.value, distance: readDistance(form.elements.distance, distanceUnit()) };
    if (Object.keys(finishTimes).length) entry.finishTimes = finishTimes;
    const conflicts = confirmPlanRaceConflicts(entry);
    if (!conflicts) return;
    const removedIds = new Set(conflicts.removable.map(workout => workout.id));
    state.workouts = state.workouts.filter(workout => !removedIds.has(workout.id));
    if (editingRace) state.races = state.races.map(item => item.id === editingRace ? entry : item);
    else state.races.push(entry);
    if (save()) {
      if (editingWorkout && removedIds.has(editingWorkout.id)) resetWorkout();
      resetRace();
      notify(`Race saved.${raceConflictMessage(conflicts)}`);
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
    writeDistance(form.elements.plannedDistance, entry.plannedDistance ?? null, distanceUnit());
    writeDistance(form.elements.actualDistance, entry.actualDistance ?? null, distanceUnit());
    editingWorkout = { id: entry.id, scope };
    renderWorkoutGoal();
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
    writeDistance(form.elements.distance, entry.distance ?? null, distanceUnit());
    const participants = new Set(Tracker.raceParticipants(entry));
    form.querySelectorAll('input[name="profileIds"]').forEach(input => {
      input.checked = participants.has(input.value);
    });
    raceResultDraft = new Map(Object.entries(entry.finishTimes || {})
      .filter(([, seconds]) => Number.isSafeInteger(seconds) && seconds > 0)
      .map(([profileId, seconds]) => [profileId, Tracker.formatFinishTime(seconds)]));
    syncRaceResultInputs();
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
    if (filteredProfile && kind === 'race') {
      form.querySelectorAll('input[name="profileIds"]').forEach(input => {
        input.checked = input.value === filteredProfile;
      });
      syncRaceResultInputs();
    } else if (filteredProfile) {
      form.elements.profileId.value = filteredProfile;
    }
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    form.elements.name.focus({ preventScroll: true });
  }

  function selectTab(selectedTab) {
    ['calendar', 'dashboard', 'runners', 'journal', 'training-guide', 'how-to', 'settings'].forEach(name => {
      $(`#${name}-view`).hidden = name !== selectedTab;
    });
    document.querySelectorAll('[data-tab]').forEach(tab => {
      const selected = tab.dataset.tab === selectedTab;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    if (selectedTab === 'dashboard') renderDashboard();
    if (selectedTab === 'runners') renderRunnerTab();
    if (selectedTab === 'journal') {
      const date = $('#journal-form').elements.date;
      if (!date.value) date.value = today;
      renderJournal();
    }
    if (selectedTab === 'training-guide') {
      renderTrainingGuide();
      renderAssignedPlans();
    }
  }

  $('.tab-nav').addEventListener('keydown', event => {
    const tabs = Array.from(document.querySelectorAll('.tab-nav [role="tab"]'));
    const index = tabs.indexOf(event.target);
    if (index === -1) return;
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    selectTab(tabs[next].dataset.tab);
    tabs[next].focus();
  });

  function beginMeasurementEdit(profile, measurement) {
    const form = $('#measurement-form');
    form.reset();
    measurementFormDirty = false;
    form.elements.date.value = measurement.date;
    form.elements.age.value = measurement.age ?? '';
    form.elements.bodyFat.value = measurement.bodyFat ?? '';
    ['height', 'weight', 'chest', 'waist', 'shoeSize'].forEach(field => {
      const value = measurement[field];
      form.elements[field].value = value ? value.value : '';
      form.elements[`${field}Unit`].value = value ? value.unit : form.elements[`${field}Unit`].options[0].value;
    });
    editingMeasurementId = measurement.id;
    editingMeasurementProfileId = profile.id;
    $('#measurement-submit').textContent = 'Save changes';
    $('#cancel-measurement-edit').hidden = false;
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function saveProfileDelete(profile) {
    state.profiles = state.profiles.filter(item => item.id !== profile.id);
    state.workouts = state.workouts.filter(item => item.profileId !== profile.id);
    state.races = Tracker.removeRaceParticipant(state.races, profile.id);
    if (state.journal) {
      if (state.journal.some(entry => entry.id === editingJournalId && entry.profileId === profile.id)) resetJournalForm();
      state.journal = state.journal.filter(entry => entry.profileId !== profile.id);
    }
    if (selectedProfileId === profile.id) {
      resetMeasurementForm();
      selectedProfileId = null;
    }
    if (editingProfileId === profile.id) resetProfileForm();
    if (editingMeasurementProfileId === profile.id) resetMeasurementForm();
    resetWorkout();
    resetRace();
    if (save()) notify(`${profile.name} deleted.`);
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
    if (action === 'select-runner') {
      if ((editingMeasurementId || measurementFormDirty) && selectedProfileId !== entryId) {
        if (!confirm('Discard the measurement entry in progress?')) return;
        resetMeasurementForm();
      }
      selectedProfileId = entryId;
      renderRunnerTab();
      return;
    }
    if (action === 'remove-scheduled-training') {
      const profile = state.profiles.find(item => item.id === selectedProfileId);
      if (!profile) return;
      const group = Tracker.scheduledTrainingGroups(state.workouts, profile.id, dateString(new Date()))
        .find(item => item.kind === button.dataset.kind && item.id === entryId);
      if (!group) {
        notify('This schedule no longer has upcoming unlogged sessions.');
        renderRunnerTab();
        return;
      }
      const warning = group.kind === 'legacy-plan'
        ? ' Older imports of this plan for this runner cannot be distinguished and will be removed together.' : '';
      if (!confirm(`Remove ${group.workouts.length} unlogged sessions from today onward for ${profile.name}? Past and logged sessions and races will be kept.${warning}`)) return;
      removeWorkoutGroup(group, `Removed ${group.workouts.length} upcoming training sessions for ${profile.name}.`);
      return;
    }
    if (action === 'remove-plan-training') {
      const profile = state.profiles.find(item => item.id === button.dataset.profileId);
      if (!profile || !['plan', 'legacy-plan'].includes(button.dataset.kind)
        || !['upcoming', 'all'].includes(button.dataset.scope)) return;
      const upcoming = button.dataset.scope === 'upcoming';
      const groups = Tracker.scheduledTrainingGroups(state.workouts, profile.id, upcoming ? dateString(new Date()) : undefined);
      const group = groups.find(item => item.kind === button.dataset.kind && item.id === entryId);
      if (!group) {
        notify('This plan no longer has sessions in the selected scope.');
        renderAssignedPlans();
        return;
      }
      const warning = group.kind === 'legacy-plan'
        ? ' Older imports of this plan for this runner cannot be distinguished and will be removed together.' : '';
      const plan = TrainingPlans.getPlans().find(item => item.id === group.workouts[0].trainingPlanId);
      const label = plan ? planText(plan.label) : group.workouts[0].trainingPlanId;
      const scope = upcoming
        ? 'unlogged sessions from today onward'
        : 'sessions, including past and logged training';
      const consequence = upcoming ? 'Past and logged sessions and races will be kept.'
        : 'This will remove recorded training history. Races will be kept.';
      if (!confirm(`Delete ${group.workouts.length} ${scope} for ${profile.name}'s ${label} plan? ${consequence}${warning}`)) return;
      removeWorkoutGroup(group, `Deleted ${group.workouts.length} ${upcoming ? 'upcoming ' : ''}plan sessions for ${profile.name}.`);
      return;
    }
    if (action === 'edit-profile') {
      const profile = state.profiles.find(item => item.id === entryId);
      if (!profile) return;
      editingProfileId = profile.id;
      $('#profile-form').elements.name.value = profile.name;
      $('#profile-form').elements.gender.value = profile.gender || '';
      $('#profile-form').elements.email.value = profile.email || '';
      $('#profile-form-title').textContent = 'Edit runner';
      $('#profile-submit').textContent = 'Save runner';
      $('#cancel-profile-edit').hidden = false;
      $('#profile-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
      $('#profile-form').elements.name.focus({ preventScroll: true });
      return;
    }
    if (action === 'edit-measurement' || action === 'delete-measurement') {
      const profile = state.profiles.find(item => item.id === selectedProfileId);
      const measurement = profile && Array.isArray(profile.measurements)
        ? profile.measurements.find(item => item.id === entryId)
        : null;
      if (!profile || !measurement) return;
      if (action === 'edit-measurement') {
        beginMeasurementEdit(profile, measurement);
      } else if (confirm(`Delete the measurements from ${displayDate(measurement.date)}?`)) {
        state.profiles = state.profiles.map(item => item.id === profile.id
          ? Tracker.deleteMeasurement(item, measurement.id)
          : item);
        if (editingMeasurementId === measurement.id) resetMeasurementForm();
        if (save()) notify('Measurement deleted.');
      }
      return;
    }
    if (action === 'previous-month' || action === 'next-month') {
      displayedMonth = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth() + (action === 'next-month' ? 1 : -1), 1);
      selectedDate = dateString(displayedMonth);
      renderCalendar();
      return;
    }
    if (action === 'today') {
      refreshToday();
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
      if (!profile || !confirm(`Delete ${profile.name} and all their workouts, races, and journal notes?`)) return;
      saveProfileDelete(profile);
      return;
    }
    if (action === 'edit-journal' || action === 'delete-journal') {
      const note = state.journal?.find(item => item.id === entryId);
      if (!note) return;
      const form = $('#journal-form');
      if (action === 'edit-journal') {
        editingJournalId = note.id;
        form.elements.profileId.value = note.profileId;
        form.elements.date.value = note.date;
        form.elements.text.value = note.text;
        $('#journal-submit').textContent = 'Save changes';
        $('#cancel-journal-edit').hidden = false;
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        form.elements.text.focus({ preventScroll: true });
      } else if (confirm('Delete this note?')) {
        state.journal = state.journal.filter(item => item.id !== note.id);
        if (editingJournalId === note.id) resetJournalForm();
        if (save()) notify('Note deleted.');
      }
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

  const dataSafety = DataSafety({
    storageKey: key,
    currentData: () => savedState,
    isStorageReadable: () => storageAvailable,
    notify
  });
  window.addEventListener('storage', event => {
    if ((event.key === key || event.key === null) && localStorage.getItem(key) !== storedText) reloadStored();
  });

  configureDistanceUnits('km', distanceUnit());
  applyMeasurementDefaults();
  render();
  dataSafety.start();
  setInterval(() => {
    refreshToday();
    renderReminders();
  }, 30000);
  window.addEventListener('focus', refreshToday);
  document.addEventListener('visibilitychange', refreshToday);
})();

const test = require('node:test');
const assert = require('node:assert/strict');
const { planComparison, isValidData, number, distanceFromKm, distanceToKm, recurrenceDates, monthGrid, updateWorkoutScope, deleteWorkoutScope, scheduledTrainingGroups, raceParticipants, planRaceConflicts, removeRaceParticipant, parseFinishTime, formatFinishTime, averageTrainingPace, raceStats, coachingSummary, dueReminders, saveMeasurement, deleteMeasurement, totals, monthlyMileage, distanceKm, journalEntries } = require('./tracker');

test('journal notes are validated, filtered, and listed newest first', () => {
  const note = (id, profileId, date, text) => ({ id, profileId, date, text });
  const journal = [note('1', 'a', '2026-01-02', 'Windy Hill'), note('2', 'b', '2026-01-03', 'flat'), note('3', 'a', '2026-01-02', 'hill repeats')];
  const data = { profiles: [], workouts: [], races: [] };
  assert.equal(isValidData({ ...data, journal }), true);
  assert.equal(isValidData({ ...data, journal: [{ ...journal[0], text: 5 }] }), false);
  assert.deepEqual(journalEntries(journal, '', '').map(entry => entry.id), ['2', '3', '1']);
  assert.deepEqual(journalEntries(journal, 'a', ' HILL ').map(entry => entry.id), ['3', '1']);
  assert.deepEqual(journalEntries(undefined, '', ''), []);
});
const { getPlans, createSchedule } = require('./training-plans');

test('accepts app data with legacy races and rejects malformed backups', () => {
  const data = {
    profiles: [{ id: 'p', name: 'Ann' }],
    workouts: [{ id: 'w', profileId: 'p', name: 'Easy', date: '2027-01-02' }],
    races: [{ id: 'r', profileId: 'p', name: 'City 10k', date: '2027-02-02' }]
  };
  assert.equal(isValidData(data), true);
  assert.equal(isValidData(null), false);
  assert.equal(isValidData({ profiles: [] }), false);
  assert.equal(isValidData({ ...data, profiles: [{ id: 'p' }] }), false);
  assert.equal(isValidData({ ...data, workouts: [{ ...data.workouts[0], date: 'tomorrow' }] }), false);
  assert.equal(isValidData({ ...data, races: [null] }), false);
  assert.equal(isValidData({ ...data, settings: { distanceUnit: 'ft', measurementSystem: 'metric' } }), false);
});

test('compares only due sessions with the plan and separates missed, unplanned and off-target runs', () => {
  const run = (date, plannedDistance, actualDistance, plannedMinutes = null, actualMinutes = null) =>
    ({ date, plannedDistance, actualDistance, plannedMinutes, actualMinutes });
  const result = planComparison([
    run('2027-01-01', 50, 50),
    run('2027-01-04', 10, 11, 60, 55),
    run('2027-01-05', 10, 8),
    run('2027-01-06', 5, 0),
    run('2027-01-07', null, 3),
    run('2027-01-10', 7, null),
    run('2027-01-11', 20, null)
  ], '2027-01-04', '2027-01-10');
  assert.deepEqual(result, {
    due: 3, completed: 2, missed: 1, unplanned: 1,
    onTarget: 1, short: 1, over: 0,
    plannedDistance: 25, actualDistance: 22, extraDistance: 3,
    plannedMinutes: 60, actualMinutes: 55,
    paceSessions: 1, plannedPace: 6, actualPace: 5
  });
});

test('empty values remain distinct from zero', () => {
  assert.equal(number(''), null);
  assert.equal(number('0'), 0);
  assert.equal(number('-1'), null);
  assert.equal(number('not a number'), null);
});

test('finds reminders within the configured lead time using local start times and a 09:00 all-day reference', () => {
  const events = [
    { id: 'timed', date: '2027-01-02', startTime: '10:00' },
    { id: 'all-day', date: '2027-01-02' },
    { id: 'later', date: '2027-01-03', startTime: '10:00' }
  ];
  assert.deepEqual(dueReminders(events, new Date(2027, 0, 2, 8, 30), 60).map(event => event.id), ['all-day']);
  assert.deepEqual(dueReminders(events, new Date(2027, 0, 2, 9, 30), 60).map(event => event.id), ['timed']);
  assert.deepEqual(dueReminders(events, new Date(2027, 0, 2, 7, 59), 60), []);
});

test('converts displayed miles to and from stored kilometres without losing empty values', () => {
  assert.equal(distanceFromKm(1.609344, 'mi'), 1);
  assert.equal(distanceToKm('1', 'mi'), 1.609344);
  assert.equal(distanceFromKm(10, 'km'), 10);
  assert.equal(distanceToKm('10', 'km'), 10);
  assert.equal(distanceToKm('', 'mi'), null);
  assert.equal(distanceToKm('0', 'mi'), 0);
  assert.equal(distanceFromKm(null, 'mi'), null);
  assert.throws(() => distanceToKm('1', 'invalid'), /kilometres or miles/);
});

test('summarises planned and actual distances independently for each runner', () => {
  const result = totals(
    [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    [{ profileId: 'a', plannedDistance: 10, actualDistance: 8 }, { profileId: 'a', plannedDistance: 5, actualDistance: null }, { profileId: 'b', plannedDistance: null, actualDistance: 4 }],
    [{ profileId: 'b' }]
  );
  assert.deepEqual(result.map(({ planned, actual, workouts, races }) => ({ planned, actual, workouts, races })), [
    { planned: 15, actual: 8, workouts: 2, races: 0 },
    { planned: 0, actual: 4, workouts: 1, races: 1 }
  ]);
});

test('summarises planned and actual mileage by month without counting missing actuals', () => {
  assert.deepEqual(monthlyMileage([
    { date: '2024-01-03', plannedDistance: 8, actualDistance: 7 },
    { date: '2024-01-10', plannedDistance: 5, actualDistance: null },
    { date: '2024-02-02', plannedDistance: 4, actualDistance: 4.5 },
    { date: '2023-12-30', plannedDistance: 10, actualDistance: 9 }
  ], ['2024-01', '2024-02']), [
    { month: '2024-01', planned: 13, actual: 7 },
    { month: '2024-02', planned: 4, actual: 4.5 }
  ]);
});

test('counts shared races for every attendee and keeps the event when one attendee is removed', () => {
  const races = [
    { id: 'legacy', profileId: 'a', name: 'Legacy 5K' },
    { id: 'shared', profileIds: ['a', 'b'], name: 'City race' }
  ];
  assert.deepEqual(raceParticipants(races[0]), ['a']);
  assert.deepEqual(totals(
    [{ id: 'a' }, { id: 'b' }],
    [],
    races
  ).map(item => item.races), [2, 1]);
  assert.deepEqual(removeRaceParticipant(races, 'a'), [
    { id: 'shared', profileIds: ['b'], name: 'City race' }
  ]);
});

test('calculates weighted training pace only from workouts with positive actual distance and time', () => {
  const workouts = [
    { profileId: 'a', actualDistance: 5, actualMinutes: 25 },
    { profileId: 'a', actualDistance: 15, actualMinutes: 90 },
    { profileId: 'a', actualDistance: 5, actualMinutes: null },
    { profileId: 'a', actualDistance: 0, actualMinutes: 10 },
    { profileId: 'a', actualDistance: 5, actualMinutes: 0 },
    { profileId: 'a', actualDistance: 'invalid', actualMinutes: 50 },
    { profileId: 'b', actualDistance: 10, actualMinutes: 70 }
  ];
  assert.equal(averageTrainingPace(workouts.filter(workout => workout.profileId === 'a')), 5.75);
  assert.equal(averageTrainingPace(workouts), 185 / 30);
  assert.equal(averageTrainingPace([{ actualDistance: 0, actualMinutes: 0 }]), null);
});

test('records race finish times and rejects malformed or zero durations', () => {
  assert.equal(parseFinishTime('1:05:03'), 3903);
  assert.equal(formatFinishTime(3903), '1:05:03');
  assert.equal(parseFinishTime(''), null);
  assert.throws(() => parseFinishTime('1:60:00'), /hours:minutes:seconds/);
  assert.throws(() => parseFinishTime('0:00:00'), /greater than zero/);
});

test('summarises race finishes per participant and compares best times only at the same distance', () => {
  const races = [
    { id: 'one', name: '5K', date: '2026-01-01', distance: 5, profileIds: ['a', 'b'], finishTimes: { a: 1500, b: 1800 } },
    { id: 'two', name: 'Another 5K', date: '2026-02-01', distance: 5, profileId: 'a', finishTimes: { a: 1400 } },
    { id: 'three', name: '10K', date: '2026-03-01', distance: 10, profileIds: ['a'], finishTimes: { a: 3000 } },
    { id: 'future', name: 'Future', date: '2027-01-01', distance: 5, profileIds: ['a', 'b'] }
  ];
  const a = raceStats(races, 'a', '2026-12-01');
  assert.equal(a.races, 4);
  assert.equal(a.upcoming, 1);
  assert.equal(a.finishes, 3);
  assert.equal(a.distance, 20);
  assert.equal(a.pace, 5900 / 60 / 20);
  assert.deepEqual(a.best.map(item => [item.distance, item.seconds, item.profileId]), [[5, 1400, 'a'], [10, 3000, 'a']]);
  const b = raceStats(races, 'b', '2026-12-01');
  assert.equal(b.races, 2);
  assert.equal(b.finishes, 1);
  assert.equal(b.distance, 5);
  const all = raceStats(races, '', '2026-12-01');
  assert.equal(all.races, 4);
  assert.equal(all.finishes, 4);
  assert.equal(all.distance, 25);
  assert.deepEqual(raceStats([], '', '2026-12-01').best, []);
  const missingDistance = raceStats([
    { date: '2026-01-01', profileIds: ['a'], distance: 0, finishTimes: { a: 1200 } },
    { date: '2026-01-02', profileIds: ['a'], finishTimes: { a: 1500 } }
  ], 'a', '2026-12-01');
  assert.equal(missingDistance.finishes, 2);
  assert.equal(missingDistance.distance, 0);
  assert.equal(missingDistance.pace, null);
  assert.deepEqual(missingDistance.best, []);
  const remaining = removeRaceParticipant([races[0]], 'a');
  assert.deepEqual(remaining[0].finishTimes, { b: 1800 });
  assert.equal(raceStats(remaining, 'b', '2026-12-01').finishes, 1);
});

test('editing and deleting a runner measurement preserves the rest of the dated history', () => {
  const legacyProfile = { id: 'legacy', name: 'Legacy runner' };
  const firstMeasurement = { id: 'first', date: '2026-01-01', age: 31 };
  assert.deepEqual(saveMeasurement(legacyProfile, firstMeasurement), {
    ...legacyProfile,
    measurements: [firstMeasurement]
  });

  const profile = {
    id: 'a',
    name: 'Runner A',
    measurements: [
      { id: 'old', date: '2026-01-01', weight: 72 },
      { id: 'latest', date: '2026-02-01', weight: 70 }
    ]
  };
  const updated = saveMeasurement(profile, { id: 'latest', date: '2026-02-01', weight: 69 });
  assert.deepEqual(updated.measurements, [
    { id: 'old', date: '2026-01-01', weight: 72 },
    { id: 'latest', date: '2026-02-01', weight: 69 }
  ]);
  assert.deepEqual(deleteMeasurement(updated, 'old').measurements, [
    { id: 'latest', date: '2026-02-01', weight: 69 }
  ]);
  assert.equal(profile.measurements[1].weight, 70);
});

test('training guide schedules editable workouts backwards from race day for one runner', () => {
  const { plan, workouts } = createSchedule('10k-beginner', '2027-06-06', 'runner-a');
  assert.equal(getPlans().length, 8);
  assert.equal(plan.weeks, 8);
  assert.equal(plan.runsPerWeek, 3);
  assert.equal(workouts.length, 23);
  assert.equal(workouts.filter(workout => workout.trainingPlanWeek === 1).length, 3);
  assert.equal(workouts.filter(workout => workout.trainingPlanWeek === 8).length, 2);
  assert.equal(workouts.filter(workout => workout.trainingPlanWeek === 1)
    .reduce((sum, workout) => sum + workout.plannedDistance, 0), 12);
  assert.ok(workouts.every(workout => workout.profileId === 'runner-a'
    && workout.date < '2027-06-06'
    && workout.actualDistance === null
    && workout.actualMinutes === null));
  assert.equal(workouts[0].date, '2027-04-11');
  assert.equal(workouts[workouts.length - 1].date, '2027-06-04');
});

test('preferred weekdays schedule training and skip race conflicts without moving workouts', () => {
  const options = { weekdays: [1, 3, 6], raceDates: ['2027-04-14', '2027-04-17', '2027-04-14'] };
  const baseline = createSchedule('10k-beginner', '2027-06-06', 'runner-a', 90, null, { weekdays: options.weekdays });
  const { workouts, skippedRaceWorkouts } = createSchedule('10k-beginner', '2027-06-06', 'runner-a', 90, null, options);
  assert.equal(skippedRaceWorkouts, 2);
  assert.deepEqual(workouts, baseline.workouts.filter(workout => !options.raceDates.includes(workout.date)));
  assert.ok(workouts.every(workout => options.weekdays.includes(new Date(`${workout.date}T00:00:00Z`).getUTCDay())));
  assert.ok(workouts.every(workout => workout.date !== '2027-06-05' && workout.date < '2027-06-06'));
  assert.deepEqual(baseline.workouts.filter(workout => workout.trainingPlanWeek === 1).map(workout => workout.date),
    ['2027-04-12', '2027-04-14', '2027-04-17']);
  assert.throws(() => createSchedule('10k-beginner', '2027-06-06', 'a', 90, null, { weekdays: [1, 3] }), /exactly 3/);
  assert.throws(() => createSchedule('10k-beginner', '2027-06-06', 'a', 90, null, { weekdays: [1, 1, 3] }), /different running days/);
  for (const plan of getPlans()) {
    const weekdays = [0, 1, 3, 4, 6].slice(0, plan.runsPerWeek);
    const generated = createSchedule(plan.id, '2027-12-05', 'runner-a', 90, null, { weekdays });
    assert.ok(generated.workouts.every(workout => weekdays.includes(new Date(`${workout.date}T00:00:00Z`).getUTCDay())
      && workout.date !== '2027-12-04' && workout.date < '2027-12-05'));
    assert.equal(generated.workouts.filter(workout => workout.trainingPlanWeek === 1).length, plan.runsPerWeek);
  }
});

test('new or changed races identify only unlogged plan conflicts for their participants', () => {
  const workouts = [
    { id: 'a', profileId: 'a', trainingPlanId: '10k-beginner', date: '2027-01-03' },
    { id: 'b-logged', profileId: 'b', trainingPlanId: '10k-beginner', date: '2027-01-03', actualDistance: 0 },
    { id: 'other', profileId: 'c', trainingPlanId: '10k-beginner', date: '2027-01-03' },
    { id: 'manual', profileId: 'a', date: '2027-01-03' },
    { id: 'another-date', profileId: 'a', trainingPlanId: '10k-beginner', date: '2027-01-04' }
  ];
  const race = { date: '2027-01-03', profileIds: ['a', 'b'] };
  const conflicts = planRaceConflicts(workouts, race, '2027-01-01');
  assert.deepEqual(conflicts.removable.map(workout => workout.id), ['a']);
  assert.equal(conflicts.loggedCount, 1);
  assert.deepEqual(planRaceConflicts(workouts, race, '2027-01-04'), { removable: [], loggedCount: 0 });
  assert.deepEqual(planRaceConflicts(workouts, { date: race.date, profileId: 'a' }, '2027-01-01').removable.map(workout => workout.id), ['a']);
});

test('ultra guide accepts 50 to 100 km and rejects distances outside that range', () => {
  const lowerBound = createSchedule('ultra-beginner', '2027-12-05', 'runner-b', 50);
  const { plan, workouts } = createSchedule('ultra-intermediate', '2027-12-05', 'runner-b', 100);
  assert.equal(lowerBound.plan.targetDistance, 50);
  assert.equal(plan.targetDistance, 100);
  assert.equal(plan.weeks, 20);
  assert.ok(workouts.every(workout => workout.date < '2027-12-05'));
  assert.throws(() => createSchedule('ultra-beginner', '2027-12-05', 'runner-b', 49), /50 and 100/);
  assert.throws(() => createSchedule('ultra-beginner', '2027-12-05', 'runner-b', 101), /50 and 100/);
});

test('race goals are carried into editable sessions and taper length increases with race distance', () => {
  for (const { id, target } of getPlans()) {
    const taperWeeks = { '10k': 1, half: 2, marathon: 3, ultra: 4 }[target];
    const { plan, workouts } = createSchedule(id, '2027-12-05', 'runner-a', 90, 7200);
    assert.equal(plan.taperWeeks, taperWeeks);
    assert.ok(workouts.every(workout => workout.goalFinishSeconds === 7200
      && workout.goalRaceDistanceKm === plan.targetDistance && workout.goalRaceDate === '2027-12-05'));
    assert.ok(workouts.every(workout => workout.date !== '2027-12-04'));
    const totalsByWeek = Array.from({ length: taperWeeks + 1 }, (_, index) =>
      workouts.filter(workout => workout.trainingPlanWeek === plan.weeks - taperWeeks + index)
        .reduce((sum, workout) => sum + workout.plannedDistance, 0));
    assert.ok(totalsByWeek.every((total, index) => !index || total < totalsByWeek[index - 1]));
  }
  assert.throws(() => createSchedule('10k-beginner', '2027-12-05', 'a', 90, 0), /finish time/);
});

test('coaching compares only the selected runner’s recorded recent training and nearest future goal', () => {
  const workouts = [
    { profileId: 'a', date: '2026-12-23', actualDistance: 5, actualMinutes: 25 },
    { profileId: 'a', date: '2026-12-17', actualDistance: 10, actualMinutes: 60 },
    { profileId: 'a', date: '2026-12-16', actualDistance: 4, actualMinutes: null },
    { profileId: 'b', date: '2026-12-23', actualDistance: 100, actualMinutes: 100 },
    { profileId: 'a', date: '2026-12-24', actualDistance: 20, actualMinutes: 100 },
    { profileId: 'a', date: '2027-01-03', goalRaceDate: '2027-01-10', goalRaceDistanceKm: 10, goalFinishSeconds: 3600 },
    { profileId: 'a', date: '2027-02-03', goalRaceDate: '2027-02-10', goalRaceDistanceKm: 21.1, goalFinishSeconds: 7200 }
  ];
  const summary = coachingSummary(workouts, 'a', '2026-12-23');
  assert.deepEqual(summary.recent, { workouts: 2, distance: 15, timedWorkouts: 2, pace: 85 / 15 });
  assert.deepEqual(summary.previous, { workouts: 1, distance: 4, timedWorkouts: 0, pace: null });
  assert.deepEqual(summary.goal, { date: '2027-01-10', distance: 10, seconds: 3600 });
  assert.equal(coachingSummary(workouts, 'b', '2026-12-23').goal, null);
  assert.deepEqual(coachingSummary(workouts, 'a', '2027-03-01').recent, { workouts: 0, distance: 0, timedWorkouts: 0, pace: null });
  assert.equal(coachingSummary(workouts, 'a', '2027-03-01').goal, null);
});

test('calculates GPX track distance without joining separate segments', () => {
  const points = [{ lat: 0, lon: 0, segment: 0 }, { lat: 0, lon: 1, segment: 0 }, { lat: 0, lon: 20, segment: 1 }, { lat: 0, lon: 21, segment: 1 }];
  assert.ok(Math.abs(distanceKm(points) - 222.39) < 0.1);
  assert.equal(distanceKm([]), 0);
});

test('generates recurrence dates for selected weekdays and month-end dates', () => {
  assert.deepEqual(recurrenceDates('2024-01-03', '2024-01-05', 'daily'), [
    '2024-01-03', '2024-01-04', '2024-01-05'
  ]);
  assert.deepEqual(recurrenceDates('2024-01-03', '2024-01-17', 'weekly'), [
    '2024-01-03', '2024-01-10', '2024-01-17'
  ]);
  assert.deepEqual(recurrenceDates('2027-01-05', '2027-01-19', 'weekly'), [
    '2027-01-05', '2027-01-12', '2027-01-19'
  ]);
  assert.deepEqual(recurrenceDates('2024-01-31', '2024-03-31', 'monthly'), [
    '2024-01-31', '2024-02-29', '2024-03-31'
  ]);
  assert.deepEqual(recurrenceDates('2024-01-03', '2024-01-14', 'weekdays', [1, 3]), [
    '2024-01-03', '2024-01-08', '2024-01-10'
  ]);
  assert.deepEqual(recurrenceDates('2024-01-03', '2024-01-18', 'biweekly'), [
    '2024-01-03', '2024-01-17'
  ]);
  assert.throws(() => recurrenceDates('2024-01-03', '2024-01-18', 'weekdays'), /weekday/);
});

test('builds a six-week Monday-first grid across month boundaries', () => {
  const dates = monthGrid(2024, 1);
  assert.equal(dates.length, 42);
  assert.equal(dates[0], '2024-01-29');
  assert.equal(dates[dates.length - 1], '2024-03-10');
});

test('series edits and deletes apply only to the selected occurrence scope', () => {
  const workouts = [
    { id: 'a', date: '2024-01-01', name: 'Run', seriesId: 'series' },
    { id: 'b', date: '2024-01-08', name: 'Run', seriesId: 'series' },
    { id: 'c', date: '2024-01-15', name: 'Run', seriesId: 'series' },
    { id: 'other', date: '2024-01-08', name: 'Other', seriesId: 'other-series' }
  ];
  const updated = updateWorkoutScope(workouts, 'b', { date: '2024-01-10', name: 'Tempo' }, 'future');
  assert.deepEqual(updated.map(({ id, date, name }) => ({ id, date, name })), [
    { id: 'a', date: '2024-01-01', name: 'Run' },
    { id: 'b', date: '2024-01-10', name: 'Tempo' },
    { id: 'c', date: '2024-01-17', name: 'Tempo' },
    { id: 'other', date: '2024-01-08', name: 'Other' }
  ]);
  assert.deepEqual(deleteWorkoutScope(workouts, 'b', 'future').map(item => item.id), ['a', 'other']);
  assert.equal(updateWorkoutScope(workouts, 'b', { date: '2024-01-09', name: 'Easy' }, 'one')[1].seriesId, undefined);
  assert.deepEqual(updateWorkoutScope(workouts, 'b', { date: '2024-01-09', name: 'Easy' }, 'series')
    .filter(item => item.seriesId === 'series').map(item => item.date), [
    '2024-01-02', '2024-01-09', '2024-01-16'
  ]);
  assert.deepEqual(deleteWorkoutScope(workouts, 'b', 'series').map(item => item.id), ['other']);
});

test('scheduled training groups isolate imports and runners and exclude past or logged workouts', () => {
  const plan = { profileId: 'a', trainingPlanId: '10k-beginner', actualDistance: null, actualMinutes: null };
  const workouts = [
    { ...plan, id: 'past', date: '2027-01-01', trainingPlanImportId: 'first' },
    { ...plan, id: 'today', date: '2027-01-02', trainingPlanImportId: 'first' },
    { ...plan, id: 'logged-zero', date: '2027-01-03', actualDistance: 0, trainingPlanImportId: 'first' },
    { ...plan, id: 'logged-time', date: '2027-01-03', actualMinutes: 30, trainingPlanImportId: 'first' },
    { ...plan, id: 'second', date: '2027-01-04', trainingPlanImportId: 'second' },
    { ...plan, id: 'other-runner', profileId: 'b', date: '2027-01-05', trainingPlanImportId: 'first' },
    { ...plan, id: 'legacy-one', date: '2027-01-06' },
    { ...plan, id: 'legacy-two', date: '2027-02-06' },
    { id: 'series', profileId: 'a', date: '2027-01-07', seriesId: 'weekly' },
    { id: 'detached', profileId: 'a', date: '2027-01-08', scheduleGroupId: 'weekly' },
    { id: 'standalone', profileId: 'a', date: '2027-01-09' }
  ];
  assert.deepEqual(scheduledTrainingGroups(workouts, 'a', '2027-01-02').map(group => ({
    kind: group.kind, id: group.id, workouts: group.workouts.map(workout => workout.id)
  })), [
    { kind: 'plan', id: 'first', workouts: ['today'] },
    { kind: 'plan', id: 'second', workouts: ['second'] },
    { kind: 'legacy-plan', id: '10k-beginner', workouts: ['legacy-one', 'legacy-two'] },
    { kind: 'series', id: 'weekly', workouts: ['series', 'detached'] }
  ]);
  const allFirst = scheduledTrainingGroups(workouts, 'a').find(group => group.id === 'first');
  assert.deepEqual(allFirst.workouts.map(workout => workout.id), ['past', 'today', 'logged-zero', 'logged-time']);
  const allOtherRunner = scheduledTrainingGroups(workouts, 'b').find(group => group.id === 'first');
  assert.deepEqual(allOtherRunner.workouts.map(workout => workout.id), ['other-runner']);
});

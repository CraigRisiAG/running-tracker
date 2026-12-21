const test = require('node:test');
const assert = require('node:assert/strict');
const { number, recurrenceDates, monthGrid, updateWorkoutScope, deleteWorkoutScope, totals, distanceKm } = require('./tracker');

test('empty values remain distinct from zero', () => {
  assert.equal(number(''), null);
  assert.equal(number('0'), 0);
  assert.equal(number('-1'), null);
  assert.equal(number('not a number'), null);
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

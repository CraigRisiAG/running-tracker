const test = require('node:test');
const assert = require('node:assert/strict');
const { number, totals, distanceKm } = require('./tracker');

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

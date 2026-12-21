(function (root) {
  function number(value) {
    if (value === '' || value === null || value === undefined) return null;
    const result = Number(value);
    return Number.isFinite(result) && result >= 0 ? result : null;
  }

  function totals(profiles, workouts, races) {
    return profiles.map(profile => {
      const entries = workouts.filter(workout => workout.profileId === profile.id);
      return {
        profile,
        planned: entries.reduce((sum, entry) => sum + (number(entry.plannedDistance) || 0), 0),
        actual: entries.reduce((sum, entry) => sum + (number(entry.actualDistance) || 0), 0),
        workouts: entries.length,
        races: races.filter(race => race.profileId === profile.id).length
      };
    });
  }

  function distanceKm(points) {
    let distance = 0;
    for (let i = 1; i < points.length; i++) {
      if (points[i].segment !== points[i - 1].segment) continue;
      const a = points[i - 1], b = points[i];
      const rad = Math.PI / 180;
      const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
      distance += 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
    }
    return distance;
  }

  const api = { number, totals, distanceKm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Tracker = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

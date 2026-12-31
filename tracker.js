(function (root) {
  const dayMilliseconds = 24 * 60 * 60 * 1000;

  function number(value) {
    if (value === '' || value === null || value === undefined) return null;
    const result = Number(value);
    return Number.isFinite(result) && result >= 0 ? result : null;
  }

  function distanceFromKm(value, unit) {
    if (value === null || value === undefined) return null;
    if (unit === 'km') return value;
    if (unit === 'mi') return value / 1.609344;
    throw new RangeError('Choose kilometres or miles.');
  }

  function distanceToKm(value, unit) {
    const distance = number(value);
    if (distance === null) return null;
    if (unit === 'km') return distance;
    if (unit === 'mi') return distance * 1.609344;
    throw new RangeError('Choose kilometres or miles.');
  }

  function parseDate(value) {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
  }

  function dateString(date) {
    return date.toISOString().slice(0, 10);
  }

  function eventStart(dateValue, timeValue) {
    if (!parseDate(dateValue)) throw new RangeError('An event has an invalid date.');
    const time = timeValue || '09:00';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new RangeError('An event has an invalid start time.');
    const [year, month, day] = dateValue.split('-').map(Number);
    const [hour, minute] = time.split(':').map(Number);
    const start = new Date(year, month - 1, day, hour, minute);
    if (start.getFullYear() !== year || start.getMonth() !== month - 1 || start.getDate() !== day
      || start.getHours() !== hour || start.getMinutes() !== minute) {
      throw new RangeError('The event start time does not exist in your local time zone.');
    }
    return start;
  }

  function dueReminders(events, now, advanceMinutes) {
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())
      || !Number.isInteger(advanceMinutes) || advanceMinutes < 1 || advanceMinutes > 10080) {
      throw new RangeError('Choose a reminder between 1 and 10080 minutes before the event.');
    }
    return events.map(event => ({ event, start: eventStart(event.date, event.startTime) }))
      .filter(({ start }) => start >= now && start - now <= advanceMinutes * 60000)
      .sort((a, b) => a.start - b.start)
      .map(({ event }) => event);
  }

  function recurrenceDates(startValue, endValue, frequency, weekdays = []) {
    const start = parseDate(startValue);
    const end = parseDate(endValue);
    if (!start || !end || start > end) throw new RangeError('Choose a valid recurrence date range.');
    if (!['daily', 'weekly', 'weekdays', 'biweekly', 'monthly'].includes(frequency)) {
      throw new RangeError('Choose a valid repeat pattern.');
    }

    const selectedWeekdays = new Set(weekdays.map(Number));
    if (frequency === 'weekdays' && (!selectedWeekdays.size || [...selectedWeekdays].some(day => !Number.isInteger(day) || day < 0 || day > 6))) {
      throw new RangeError('Choose at least one weekday.');
    }

    const dates = [];
    if (frequency === 'monthly') {
      const startDay = start.getUTCDate();
      const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
      while (month <= end) {
        const lastDay = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
        const occurrence = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), Math.min(startDay, lastDay)));
        if (occurrence >= start && occurrence <= end) dates.push(dateString(occurrence));
        month.setUTCMonth(month.getUTCMonth() + 1);
      }
      return dates;
    }

    const firstWeek = new Date(start);
    firstWeek.setUTCDate(firstWeek.getUTCDate() - ((firstWeek.getUTCDay() + 6) % 7));
    for (let date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
      const elapsedDays = Math.round((date - start) / dayMilliseconds);
      const include = frequency === 'daily'
        || (frequency === 'weekly' && elapsedDays % 7 === 0)
        || (frequency === 'biweekly' && elapsedDays % 14 === 0)
        || (frequency === 'weekdays'
          && selectedWeekdays.has(date.getUTCDay())
          && Math.floor((date - firstWeek) / (7 * dayMilliseconds)) >= 0);
      if (include) dates.push(dateString(date));
    }
    return dates;
  }

  function monthGrid(year, month) {
    const first = new Date(Date.UTC(year, month, 1));
    const firstDay = new Date(first);
    firstDay.setUTCDate(firstDay.getUTCDate() - ((firstDay.getUTCDay() + 6) % 7));
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(firstDay);
      date.setUTCDate(date.getUTCDate() + index);
      return dateString(date);
    });
  }

  function updateWorkoutScope(workouts, targetId, updated, scope) {
    const target = workouts.find(workout => workout.id === targetId);
    if (!target) return workouts;
    const seriesId = target.seriesId;
    if (!seriesId || scope === 'one') {
      return workouts.map(workout => {
        if (workout.id !== targetId) return workout;
        const result = { ...workout, ...updated, id: workout.id };
        delete result.seriesId;
        return result;
      });
    }

    const dayOffset = Math.round((parseDate(updated.date) - parseDate(target.date)) / dayMilliseconds);
    return workouts.map(workout => {
      if (workout.seriesId !== seriesId || (scope === 'future' && workout.date < target.date)) return workout;
      const date = parseDate(workout.date);
      date.setUTCDate(date.getUTCDate() + dayOffset);
      return { ...workout, ...updated, id: workout.id, date: dateString(date), seriesId };
    });
  }

  function deleteWorkoutScope(workouts, targetId, scope) {
    const target = workouts.find(workout => workout.id === targetId);
    if (!target) return workouts;
    if (!target.seriesId || scope === 'one') return workouts.filter(workout => workout.id !== targetId);
    return workouts.filter(workout => {
      if (workout.seriesId !== target.seriesId) return true;
      return scope === 'future' && workout.date < target.date;
    });
  }

  function scheduledTrainingGroups(workouts, profileId, fromDate) {
    const groups = new Map();
    for (const workout of workouts) {
      if (workout.profileId !== profileId) continue;
      if (fromDate !== undefined && (workout.date < fromDate
        || workout.actualDistance != null || workout.actualMinutes != null)) continue;
      let kind;
      let groupId;
      if (workout.trainingPlanId) {
        kind = workout.trainingPlanImportId ? 'plan' : 'legacy-plan';
        groupId = workout.trainingPlanImportId || workout.trainingPlanId;
      } else if (workout.scheduleGroupId || workout.seriesId) {
        kind = 'series';
        groupId = workout.scheduleGroupId || workout.seriesId;
      } else {
        continue;
      }
      const key = JSON.stringify([kind, groupId]);
      if (!groups.has(key)) groups.set(key, { kind, id: groupId, workouts: [] });
      groups.get(key).workouts.push(workout);
    }
    return Array.from(groups.values(), group => ({
      ...group,
      workouts: group.workouts.sort((a, b) => a.date.localeCompare(b.date))
    })).sort((a, b) => a.workouts[0].date.localeCompare(b.workouts[0].date));
  }

  function raceParticipants(race) {
    if (Array.isArray(race.profileIds)) return race.profileIds;
    return race.profileId ? [race.profileId] : [];
  }

  function planRaceConflicts(workouts, race, fromDate) {
    if (race.date < fromDate) return { removable: [], loggedCount: 0 };
    const participants = new Set(raceParticipants(race));
    const conflicts = workouts.filter(workout => workout.trainingPlanId && workout.date === race.date
      && participants.has(workout.profileId));
    return {
      removable: conflicts.filter(workout => workout.actualDistance == null && workout.actualMinutes == null),
      loggedCount: conflicts.filter(workout => workout.actualDistance != null || workout.actualMinutes != null).length
    };
  }

  function removeRaceParticipant(races, profileId) {
    return races.flatMap(race => {
      const profileIds = raceParticipants(race).filter(id => id !== profileId);
      if (!profileIds.length) return [];
      const updated = { ...race, profileIds };
      delete updated.profileId;
      if (race.finishTimes) {
        updated.finishTimes = Object.fromEntries(Object.entries(race.finishTimes).filter(([id]) => id !== profileId));
      }
      return [updated];
    });
  }

  function parseFinishTime(value) {
    if (!value.trim()) return null;
    const match = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(value.trim());
    if (!match) throw new RangeError('Enter finish times as hours:minutes:seconds, for example 1:45:30.');
    const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    if (!seconds) throw new RangeError('Finish time must be greater than zero.');
    return seconds;
  }

  function formatFinishTime(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds % 3600 / 60);
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function averageTrainingPace(workouts) {
    let distance = 0;
    let minutes = 0;
    workouts.forEach(workout => {
      const actualDistance = number(workout.actualDistance);
      const actualMinutes = number(workout.actualMinutes);
      if (actualDistance > 0 && actualMinutes > 0) {
        distance += actualDistance;
        minutes += actualMinutes;
      }
    });
    return distance ? minutes / distance : null;
  }

  function coachingSummary(workouts, profileId, today) {
    const currentDate = parseDate(today);
    if (!currentDate || !profileId) throw new RangeError('Choose a runner and valid date.');
    const runnerWorkouts = workouts.filter(workout => workout.profileId === profileId);
    const period = (startDays, endDays) => {
      const entries = runnerWorkouts.filter(workout => {
        const date = parseDate(workout.date);
        const daysAgo = date ? (currentDate - date) / dayMilliseconds : NaN;
        return daysAgo >= startDays && daysAgo <= endDays
          && (number(workout.actualDistance) > 0 || number(workout.actualMinutes) > 0);
      });
      return {
        workouts: entries.length,
        distance: entries.reduce((sum, workout) => sum + (number(workout.actualDistance) || 0), 0),
        timedWorkouts: entries.filter(workout => number(workout.actualDistance) > 0 && number(workout.actualMinutes) > 0).length,
        pace: averageTrainingPace(entries)
      };
    };
    const goals = runnerWorkouts
      .filter(workout => parseDate(workout.goalRaceDate) && workout.goalRaceDate >= today
        && number(workout.goalRaceDistanceKm) > 0
        && Number.isSafeInteger(workout.goalFinishSeconds) && workout.goalFinishSeconds > 0)
      .sort((a, b) => a.goalRaceDate.localeCompare(b.goalRaceDate));
    const goal = goals[0];
    return {
      recent: period(0, 6),
      previous: period(7, 13),
      goal: goal ? { date: goal.goalRaceDate, distance: goal.goalRaceDistanceKm, seconds: goal.goalFinishSeconds } : null
    };
  }

  function raceStats(races, profileId, today) {
    const relevant = races.filter(race => !profileId || raceParticipants(race).includes(profileId));
    const best = new Map();
    let finishes = 0;
    let distance = 0;
    let seconds = 0;
    relevant.forEach(race => {
      const raceDistance = number(race.distance);
      const participants = new Set(raceParticipants(race));
      participants.forEach(id => {
        if (profileId && id !== profileId) return;
        const time = race.finishTimes?.[id];
        if (!Number.isSafeInteger(time) || time <= 0) return;
        finishes++;
        if (!(raceDistance > 0)) return;
        distance += raceDistance;
        seconds += time;
        const previous = best.get(raceDistance);
        if (!previous || time < previous.seconds) {
          best.set(raceDistance, { distance: raceDistance, seconds: time, profileId: id, raceName: race.name, date: race.date });
        }
      });
    });
    return {
      races: relevant.length,
      upcoming: relevant.filter(race => race.date >= today).length,
      finishes,
      distance,
      pace: distance ? seconds / 60 / distance : null,
      best: Array.from(best.values()).sort((a, b) => a.distance - b.distance)
    };
  }

  function saveMeasurement(profile, measurement) {
    const measurements = Array.isArray(profile.measurements) ? profile.measurements : [];
    const exists = measurements.some(entry => entry.id === measurement.id);
    return {
      ...profile,
      measurements: exists
        ? measurements.map(entry => entry.id === measurement.id ? measurement : entry)
        : [...measurements, measurement]
    };
  }

  function deleteMeasurement(profile, measurementId) {
    const measurements = Array.isArray(profile.measurements) ? profile.measurements : [];
    return {
      ...profile,
      measurements: measurements.filter(entry => entry.id !== measurementId)
    };
  }

  function totals(profiles, workouts, races) {
    return profiles.map(profile => {
      const entries = workouts.filter(workout => workout.profileId === profile.id);
      return {
        profile,
        planned: entries.reduce((sum, entry) => sum + (number(entry.plannedDistance) || 0), 0),
        actual: entries.reduce((sum, entry) => sum + (number(entry.actualDistance) || 0), 0),
        workouts: entries.length,
        races: races.filter(race => raceParticipants(race).includes(profile.id)).length
      };
    });
  }

  function monthlyMileage(workouts, monthKeys) {
    const totalsByMonth = new Map(monthKeys.map(month => [month, { month, planned: 0, actual: 0 }]));
    workouts.forEach(workout => {
      const month = totalsByMonth.get(workout.date.slice(0, 7));
      if (!month) return;
      month.planned += number(workout.plannedDistance) || 0;
      month.actual += number(workout.actualDistance) || 0;
    });
    return monthKeys.map(month => totalsByMonth.get(month));
  }

  // Within 10% of the planned distance counts as on target.
  function distanceOutcome(planned, actual) {
    if (!(planned > 0) || !(actual > 0)) return null;
    const ratio = actual / planned;
    if (ratio < 0.9 - 1e-9) return 'short';
    return ratio > 1.1 + 1e-9 ? 'over' : 'on-target';
  }

  function sessionStatus(workout, today) {
    const planned = number(workout.plannedDistance) > 0 || number(workout.plannedMinutes) > 0;
    const logged = number(workout.actualDistance) > 0 || number(workout.actualMinutes) > 0;
    if (workout.date > today || (!planned && !logged)) return null;
    if (!planned) return 'unplanned';
    if (logged) return 'completed';
    // Today's session is not missed until the day is over.
    return workout.date < today ? 'missed' : null;
  }

  function planComparison(workouts, from, today) {
    const result = {
      due: 0, completed: 0, missed: 0, unplanned: 0,
      onTarget: 0, short: 0, over: 0,
      plannedDistance: 0, actualDistance: 0, extraDistance: 0,
      plannedMinutes: 0, actualMinutes: 0,
      paceSessions: 0, plannedPace: null, actualPace: null
    };
    const paced = { plannedDistance: 0, plannedMinutes: 0, actualDistance: 0, actualMinutes: 0 };
    for (const workout of workouts) {
      const status = workout.date >= from && sessionStatus(workout, today);
      if (!status) continue;
      const values = Object.fromEntries(Object.keys(paced).map(field => [field, number(workout[field]) || 0]));
      if (status === 'unplanned') result.unplanned++;
      else {
        result.due++;
        result[status]++;
      }
      result.plannedDistance += values.plannedDistance;
      result.actualDistance += values.actualDistance;
      if (!values.plannedDistance) result.extraDistance += values.actualDistance;
      result.plannedMinutes += values.plannedMinutes;
      result.actualMinutes += values.actualMinutes;
      const outcome = distanceOutcome(values.plannedDistance, values.actualDistance);
      if (outcome) result[outcome === 'on-target' ? 'onTarget' : outcome]++;
      if (Object.values(values).every(value => value > 0)) {
        result.paceSessions++;
        Object.keys(paced).forEach(field => { paced[field] += values[field]; });
      }
    }
    if (result.paceSessions) {
      result.plannedPace = paced.plannedMinutes / paced.plannedDistance;
      result.actualPace = paced.actualMinutes / paced.actualDistance;
    }
    return result;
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

  function isValidData(data) {
    const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
    const isText = value => typeof value === 'string' && value !== '';
    const isRecord = value => isObject(value) && isText(value.id);
    const isEvent = value => isRecord(value) && typeof value.name === 'string' && Boolean(parseDate(value.date));
    return isObject(data)
      && [data.profiles, data.workouts, data.races].every(Array.isArray)
      && data.profiles.every(profile => isRecord(profile) && typeof profile.name === 'string'
        && (profile.measurements === undefined || Array.isArray(profile.measurements)
          && profile.measurements.every(entry => isRecord(entry) && Boolean(parseDate(entry.date)))))
      && data.workouts.every(workout => isEvent(workout) && isText(workout.profileId))
      && data.races.every(race => isEvent(race) && (race.profileIds === undefined
        ? isText(race.profileId)
        : Array.isArray(race.profileIds) && race.profileIds.every(isText)))
      && (data.journal === undefined || Array.isArray(data.journal) && data.journal.every(entry =>
        isRecord(entry) && isText(entry.profileId) && isText(entry.text) && Boolean(parseDate(entry.date))))
      && (data.settings === undefined || isObject(data.settings)
        && ['km', 'mi'].includes(data.settings.distanceUnit)
        && ['metric', 'imperial'].includes(data.settings.measurementSystem));
  }

  function hasRecords(data) {
    return data.profiles.length + data.workouts.length + data.races.length > 0;
  }

  // Newest date first; notes sharing a date keep the most recently added on top.
  function journalEntries(entries, profileId, query) {
    const search = String(query || '').trim().toLowerCase();
    return (entries || [])
      .filter(entry => (!profileId || entry.profileId === profileId) && entry.text.toLowerCase().includes(search))
      .reverse()
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  const api = {
    journalEntries,
    isValidData,
    hasRecords,
    number,
    distanceFromKm,
    distanceToKm,
    eventStart,
    dueReminders,
    recurrenceDates,
    monthGrid,
    updateWorkoutScope,
    deleteWorkoutScope,
    scheduledTrainingGroups,
    raceParticipants,
    planRaceConflicts,
    removeRaceParticipant,
    parseFinishTime,
    formatFinishTime,
    averageTrainingPace,
    coachingSummary,
    raceStats,
    saveMeasurement,
    deleteMeasurement,
    totals,
    monthlyMileage,
    distanceOutcome,
    sessionStatus,
    planComparison,
    distanceKm
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Tracker = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

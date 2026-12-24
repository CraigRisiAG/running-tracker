(function (root) {
  const dayMilliseconds = 24 * 60 * 60 * 1000;
  const plans = [
    { id: '10k-beginner', label: '10 km · Beginner-friendly', target: '10k', distanceKm: 10, level: 'Beginner-friendly', weeks: 8, runsPerWeek: 3, peakWeeklyKm: 22, peakLongRunKm: 9, description: 'Assumes you can comfortably run 5 km. Builds gradually with easy, quality, and long sessions.' },
    { id: '10k-intermediate', label: '10 km · Intermediate', target: '10k', distanceKm: 10, level: 'Intermediate', weeks: 8, runsPerWeek: 4, peakWeeklyKm: 35, peakLongRunKm: 13, description: 'For runners with a consistent base. Adds a recovery run and more quality volume.' },
    { id: 'half-beginner', label: 'Half marathon · Beginner-friendly', target: 'half', distanceKm: 21.1, level: 'Beginner-friendly', weeks: 12, runsPerWeek: 3, peakWeeklyKm: 38, peakLongRunKm: 17, description: 'Assumes comfortable recent 5 km running. Builds endurance with three runs per week.' },
    { id: 'half-intermediate', label: 'Half marathon · Intermediate', target: 'half', distanceKm: 21.1, level: 'Intermediate', weeks: 12, runsPerWeek: 4, peakWeeklyKm: 52, peakLongRunKm: 21, description: 'For runners with a steady weekly base, with tempo work and a longer endurance run.' },
    { id: 'marathon-beginner', label: 'Marathon · Beginner-friendly', target: 'marathon', distanceKm: 42.2, level: 'Beginner-friendly', weeks: 16, runsPerWeek: 4, peakWeeklyKm: 58, peakLongRunKm: 30, description: 'Assumes consistent running and a comfortable 10 km base before starting.' },
    { id: 'marathon-intermediate', label: 'Marathon · Intermediate', target: 'marathon', distanceKm: 42.2, level: 'Intermediate', weeks: 16, runsPerWeek: 5, peakWeeklyKm: 78, peakLongRunKm: 34, description: 'For runners with consistent weekly mileage and prior long-run experience.' },
    { id: 'ultra-beginner', label: 'Ultra · Beginner-friendly', target: 'ultra', level: 'Beginner-friendly', weeks: 20, runsPerWeek: 4, weeklyFactor: 0.9, longRunFactor: 0.48, description: 'A gradual 50–100 km ultra build. The upper end requires a substantial existing base.' },
    { id: 'ultra-intermediate', label: 'Ultra · Intermediate', target: 'ultra', level: 'Intermediate', weeks: 20, runsPerWeek: 5, weeklyFactor: 1.1, longRunFactor: 0.55, description: 'A higher-volume 50–100 km build for experienced runners comfortable with sustained mileage.' }
  ];

  function parseDate(value) {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
  }

  function formatDate(date) {
    return date.toISOString().slice(0, 10);
  }

  function addDays(date, days) {
    const result = new Date(date);
    result.setUTCDate(result.getUTCDate() + days);
    return result;
  }

  function roundDistance(distance) {
    return Math.max(1, Math.round(distance * 2) / 2);
  }

  function getPlan(planId, ultraDistance = 90) {
    const definition = plans.find(plan => plan.id === planId);
    if (!definition) throw new RangeError('Choose a training plan.');
    const targetDistance = definition.target === 'ultra' ? Number(ultraDistance) : definition.distanceKm;
    if (definition.target === 'ultra' && (!Number.isFinite(targetDistance) || targetDistance < 50 || targetDistance > 100)) {
      throw new RangeError('Choose an ultra distance between 50 and 100 km.');
    }

    return {
      id: definition.id,
      label: definition.label,
      target: definition.target,
      targetDistance,
      level: definition.level,
      weeks: definition.weeks,
      runsPerWeek: definition.runsPerWeek,
      taperWeeks: { '10k': 1, half: 2, marathon: 3, ultra: 4 }[definition.target],
      description: definition.description,
      peakWeeklyKm: definition.peakWeeklyKm || targetDistance * definition.weeklyFactor,
      peakLongRunKm: definition.peakLongRunKm || Math.min(55, targetDistance * definition.longRunFactor)
    };
  }

  function weekLoad(week, plan) {
    const taperLoads = {
      1: [0.25],
      2: [0.6, 0.25],
      3: [0.72, 0.5, 0.25],
      4: [0.8, 0.65, 0.5, 0.25]
    }[plan.taperWeeks];
    const buildWeeks = plan.weeks - plan.taperWeeks;
    if (week > buildWeeks) return taperLoads[week - buildWeeks - 1];
    let load = 0.55 + (0.4 * (week - 1)) / Math.max(1, buildWeeks - 1);
    if (week % 4 === 0 && week < buildWeeks) load *= 0.78;
    return load;
  }

  function createSchedule(planId, raceDateValue, profileId, ultraDistance = 90, goalFinishSeconds = null, options = {}) {
    const plan = getPlan(planId, ultraDistance);
    const raceDate = parseDate(raceDateValue);
    if (!raceDate || !profileId) throw new RangeError('Choose a valid race date and runner.');
    if (goalFinishSeconds !== null && (!Number.isSafeInteger(goalFinishSeconds) || goalFinishSeconds <= 0 || goalFinishSeconds > 3599999)) {
      throw new RangeError('Choose a valid goal finish time.');
    }

    let offsets = {
      3: [0, 2, 5],
      4: [0, 1, 3, 5],
      5: [0, 1, 3, 5, 6]
    }[plan.runsPerWeek];
    if (options.weekdays !== undefined) {
      if (!Array.isArray(options.weekdays) || options.weekdays.length !== plan.runsPerWeek
        || new Set(options.weekdays).size !== plan.runsPerWeek
        || options.weekdays.some(day => !Number.isInteger(day) || day < 0 || day > 6)) {
        throw new RangeError(`Choose exactly ${plan.runsPerWeek} different running days for this plan.`);
      }
      const selected = new Set(options.weekdays);
      offsets = Array.from({ length: 7 }, (_, offset) => offset)
        .filter(offset => selected.has(addDays(raceDate, offset).getUTCDay()));
    }
    if (options.raceDates !== undefined
      && (!Array.isArray(options.raceDates) || options.raceDates.some(date => !parseDate(date)))) {
      throw new RangeError('A race has an invalid date.');
    }
    const raceDates = new Set(options.raceDates || []);
    const weights = {
      3: [0.44, 0.56],
      4: [0.28, 0.34, 0.38],
      5: [0.22, 0.28, 0.22, 0.28]
    }[plan.runsPerWeek];
    const workouts = [];
    let skippedRaceWorkouts = 0;

    for (let week = 1; week <= plan.weeks; week++) {
      const baseDaysBeforeRace = (plan.weeks - week + 1) * 7;
      const finalWeek = week === plan.weeks;
      const finalOffsets = options.weekdays === undefined ? [1, 5] : offsets.filter(offset => offset !== 6);
      const finalDays = finalOffsets.length > 1 ? [finalOffsets[0], finalOffsets[finalOffsets.length - 1]] : finalOffsets;
      const sessions = finalWeek
        ? finalDays.map((offset, index) => ({ name: index === 1 ? 'Pre-race shakeout' : 'Easy run', offset }))
        : offsets.map((offset, index) => ({
          name: index === offsets.length - 1 ? 'Long run'
            : index === 1 ? 'Quality workout'
              : index === offsets.length - 2 && offsets.length > 3 ? 'Recovery run'
                : index === offsets.length - 3 && offsets.length > 4 ? 'Steady run'
                  : 'Easy run',
          offset
        }));

      const load = weekLoad(week, plan);
      const weeklyDistance = plan.peakWeeklyKm * load;
      const longRunDistance = finalWeek ? null : Math.min(plan.peakLongRunKm * load, weeklyDistance * 0.5);
      const nonLongRunDistance = finalWeek
        ? [Math.max(2, roundDistance(plan.targetDistance * 0.08)), Math.max(1.5, roundDistance(plan.targetDistance * 0.04))]
        : weights.map(weight => roundDistance((weeklyDistance - longRunDistance) * weight));

      sessions.forEach((session, index) => {
        const daysBeforeRace = baseDaysBeforeRace - session.offset;
        const date = addDays(raceDate, -daysBeforeRace);
        const scheduledDate = formatDate(date);
        if (raceDates.has(scheduledDate)) {
          skippedRaceWorkouts++;
          return;
        }
        const isLongRun = session.name === 'Long run';
        const plannedDistance = finalWeek
          ? nonLongRunDistance[index]
          : isLongRun ? roundDistance(longRunDistance) : nonLongRunDistance[index];
        const notes = session.name === 'Quality workout'
          ? 'Controlled tempo or intervals; include warm-up and cool-down in the planned distance.'
          : session.name === 'Long run'
            ? 'Comfortable conversational effort. Plan hydration and fueling for longer sessions.'
            : session.name === 'Pre-race shakeout'
              ? 'Keep this short and easy; rest if you feel fatigued.'
              : 'Comfortable conversational effort; prioritize recovery.';
        const workout = {
          profileId,
          date: scheduledDate,
          name: `${session.name} · Week ${week}`,
          plannedDistance,
          plannedMinutes: null,
          actualDistance: null,
          actualMinutes: null,
          notes,
          trainingPlanId: plan.id,
          trainingPlanWeek: week
        };
        if (goalFinishSeconds !== null) {
          workout.goalFinishSeconds = goalFinishSeconds;
          workout.goalRaceDistanceKm = plan.targetDistance;
          workout.goalRaceDate = raceDateValue;
        }
        workouts.push(workout);
      });
    }

    return { plan, workouts, skippedRaceWorkouts };
  }

  const api = {
    getPlans: () => plans.map(({ id, label, target, level, weeks, runsPerWeek, description }) => ({
      id, label, target, level, weeks, runsPerWeek, description
    })),
    getPlan,
    createSchedule
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TrainingPlans = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

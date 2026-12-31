# Strideboard

[![CI](https://github.com/CraigRisiAG/running-tracker/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/CraigRisiAG/running-tracker/actions/workflows/ci.yml)

A simple, local-first running tracker for multiple runners. Use a monthly calendar to plan workouts, log actual distance and time against each planned event, and track races. The team overview and runner breakdown compare planned and actual distances across all profiles.

## Get started

Install Node.js, then run the app from this folder:

```sh
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173) in a modern browser. Stop the local server with `Ctrl+C`. Create and manage profiles in the **Runners** tab, then select a calendar date and choose **+ Training** or **+ Race**. A race can include multiple runners; select everyone attending when creating or editing it. Month navigation and the runner filter help you browse the schedule. Future dates and upcoming recurring events are shown distinctly from training, races, missed workouts, and workouts with actual results. Use the × on a calendar event to delete it; recurring events offer occurrence, future-occurrence, or whole-series deletion.

Training can repeat daily, weekly, on selected weekdays, every two weeks, or monthly through a chosen end date. Future occurrences are created as upcoming events in the calendar. Actual distance and time are logged separately on each occurrence. The **Training Guide** offers beginner-friendly and intermediate 10 km, half-marathon, marathon, and 50–100 km ultra templates. Choose a runner and race day to schedule the plan backwards, preview it, and import editable workouts to that runner's calendar; optionally add the goal race too. Plans are general templates, not individualized coaching. The **Runners** tab stores dated age, height, weight, body fat, chest, waist, and shoe-size measurements; choose units for each entry. Open the **Dashboard** tab for all-time team totals, runner breakdowns, and monthly planned-versus-actual mileage for the last 12 months. Its **Planned vs actual** section compares a chosen runner and period: distance, time and pace against plan, completed and missed sessions, on-target results (distance within 10% of plan), the last eight weeks, runners side by side, and the latest sessions. It counts only sessions due so far; today's session counts once logged, and unplanned runs add to distance but not to session completion.

On **Runners**, select **Measurements & training** for a runner and use **Remove upcoming** under Scheduled training to remove today's and future unlogged sessions from a plan or recurring schedule. Past sessions, sessions with actual distance or time (including zero), and races remain. Each new plan import is listed separately; older imports of the same plan for the same runner are grouped together because they lack unique import identifiers. Individually edited occurrences of older recurring schedules may no longer be linked to their original series.

**Training Guide → Assigned training plans** lists imported plans by runner. Choose **Remove upcoming** to preserve past and logged sessions, or **Delete all sessions** to remove all of that runner's sessions in the plan, including recorded history. Both options keep races; older imports of the same plan for a runner are grouped and removed together.

An optional email address can be saved on each runner profile and opened using its email link. Addresses are stored locally and do not yet enable email reminders.

Edit a race on the calendar to record optional finish times for each attendee in hours:minutes:seconds. The runner-filtered dashboard shows weighted average training and race pace, race event and finish counts, race distance, and the fastest finish at each exact distance. Only workouts with positive actual distance and time contribute to training pace. A shared race counts once as an event but once per finisher in result totals.

When importing a training plan, optionally enter a goal race finish time in hours:minutes:seconds. The preview and each imported workout's edit form show the equivalent race pace in the selected distance unit; this is a reference, not a pace to use for every session. The reference is saved with each workout when imported and does not change if the calendar race is edited. New plans taper over one week for 10 km, two for a half marathon, three for a marathon, and four for an ultra. The day before the race has no scheduled workout; other unscheduled days offer recovery. Changing preferred days does not reschedule previously imported plans.

Choose exactly the plan's recommended number of preferred running days when importing; these days are saved for that runner after a successful import. Plan workouts are scheduled on those days, except that the day before the goal race is kept free. Sessions on existing race dates for the runner are skipped, not moved. When a race is added or changed later, confirm removal of conflicting unlogged plan sessions or cancel saving the race; logged sessions and past sessions remain. Skipped sessions are not restored automatically if a race moves or is deleted, and manually edited workouts are not automatically rescheduled.

Select a runner on the Dashboard to see observations from their last seven days of logged training, a comparison with the preceding seven days, and optional cross-training ideas. Tips do not change workouts. These general plans and tips are not personalized coaching or medical advice; stop if you experience pain or concerning symptoms and seek professional advice.

Data is saved in this browser on this device and does not sync between browsers or devices.

## Run journal

The **Journal** tab keeps dated notes for each runner, shown with that day's runs and races, with a runner filter and text search. Notes are stored only on this computer (the browser, the backup folder, and any copy you download) and are not sent online. They are not encrypted or password protected. Browser spell check is off in the note box so typed text is not passed to online spelling services. Deleting a runner also deletes their notes.

## Backups and security

While the app runs through `npm start`, each change is also written to `StrideboardBackups` in your user profile. Set the `STRIDEBOARD_BACKUP_DIR` environment variable to use another folder. The newest 50 backups are kept, plus the first and last of each of the last 60 days on which data changed. An empty app is never backed up, so clearing browser data does not push out earlier copies.

Under **Settings → Backups and recovery** you can restore a backup (for example to undo a deletion), download a copy, or restore from a downloaded file. Restoring replaces all data in the browser after backing up what is there. If the browser has no data but backups exist, the app offers to restore one. Browsers that share this computer also share the backup folder; check the date and record counts before restoring.

The server listens only on `127.0.0.1`, serves only the app's own files, rejects requests for other host names or from other websites, and sends a restrictive content security policy. A change from an out-of-date tab is not saved.

Limitations: data and backups are not encrypted and there is no sign-in. Anyone using your Windows account can read them, and other accounts signed in to this computer could read backups while the server is running. Backups on the same computer do not protect against disk failure or loss, so keep a downloaded copy elsewhere.

Use **Settings** to display and enter distances in kilometres or miles and set metric or imperial defaults for new measurements. Existing distances remain stored in kilometres, and saved measurement units are preserved.

Workouts and races can have an optional local start time. Enable in-app reminders in **Settings** and choose how many minutes ahead to show them. Reminders appear while the app tab is open; events without a start time use 09:00 local time as their reminder reference. Email reminders and automatic calendar synchronization are not yet available.

Open the **How to Use** tab in the app for step-by-step instructions for runners, training, races, plans, the dashboard, and GPX imports.

## Garmin and Strava

Export an individual activity as a GPX file from Garmin Connect or Strava, then use **Import an activity** and select its runner. The app calculates distance from track points and elapsed time from timestamps. Imported activities are new workouts; edit them to add planned values. Importing the same file twice creates two workouts. Account connections and manual or automatic API sync are not yet supported.

## Tests

With Node.js installed, run `npm test` for the unit tests. They need no install.

For the browser (UI) tests and coverage, set up once:

```sh
npm install
npx playwright install chromium
```

Then:

- `npm run test:ui` runs only the browser tests.
- `npm run verify` runs what the pipeline checks: all tests with coverage, failing if coverage is below the minimums. Open `coverage/lcov-report/index.html` to see which lines are not covered.

The browser tests are in [e2e](e2e). Each starts its own server on a spare port with a temporary backup folder and a fresh browser, so your data and a running app are not touched. The date is fixed, so results do not depend on when they run. `c8` and Playwright are development dependencies only; running the app needs no install.

### Pipeline

GitHub Actions runs [.github/workflows/ci.yml](.github/workflows/ci.yml) on every pull request and every push to `main`, on Ubuntu with Node 24 and Windows with Node 20. Each run's summary page shows test counts and coverage per file, and keeps the JUnit results and coverage reports for 90 days.

[scripts/coverage-report.js](scripts/coverage-report.js) sets minimum coverage for two groups:

| Group | Lines | Branches | Functions |
| --- | ---: | ---: | ---: |
| Browser UI (`app.js`, `data-safety.js`) | 88% | 74% | 95% |
| Logic and server (other root JavaScript files) | 93% | 88% | 95% |

New JavaScript files in the root folder join the second group automatically. Minimums apply to each group's files combined, so a small untested addition can still pass; check the per-file table. The browser tests run in Chromium only and do not check visual layout. Coverage misses code that runs just before a page reload, such as the last steps of restoring a backup, even though the tests exercise it.

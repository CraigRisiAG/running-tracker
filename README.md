# Strideboard

A simple, local-first running tracker for multiple runners. Create individual training calendars, plan workouts, record actual distance and time, and track races. The team overview and runner breakdown compare planned and actual distances across all profiles.

## Get started

Install Node.js, then run the app from this folder:

```sh
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173) in a modern browser. Stop the local server with `Ctrl+C`. Add a runner, then add workouts and races. Use the runner filter to view one calendar, and edit a workout after training to record what actually happened.

Data is saved in this browser on this device. Clearing browser data removes it; it does not automatically sync between browsers or devices.

## Garmin and Strava

Export an individual activity as a GPX file from Garmin Connect or Strava, then use **Import an activity** and select its runner. The app calculates distance from track points and elapsed time from timestamps. Imported activities are new workouts; edit them to add planned values. Importing the same file twice creates two workouts. Automatic account connection and sync are not supported.

## Tests

With Node.js installed, run `npm test`.

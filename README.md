# Strideboard

A simple, local-first running tracker for multiple runners. Use a monthly calendar to plan workouts, log actual distance and time against each planned event, and track races. The team overview and runner breakdown compare planned and actual distances across all profiles.

## Get started

Install Node.js, then run the app from this folder:

```sh
npm start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173) in a modern browser. Stop the local server with `Ctrl+C`. Add a runner, select a calendar date, then choose **+ Training** or **+ Race**. Month navigation and the runner filter help you browse the schedule. Future dates, training, races, missed workouts, and workouts with actual results have distinct calendar colours.

Training can repeat daily, weekly, on selected weekdays, every two weeks, or monthly through a chosen end date. Edit or delete a recurring workout occurrence, that occurrence and later ones, or its entire series. Actual distance and time are logged separately on each occurrence.

Data is saved in this browser on this device. Clearing browser data removes it; it does not automatically sync between browsers or devices.

## Garmin and Strava

Export an individual activity as a GPX file from Garmin Connect or Strava, then use **Import an activity** and select its runner. The app calculates distance from track points and elapsed time from timestamps. Imported activities are new workouts; edit them to add planned values. Importing the same file twice creates two workouts. Automatic account connection and sync are not supported.

## Tests

With Node.js installed, run `npm test`.

# Study Planner

**Live:** https://mirmueezakhtar.github.io/study-planner/

Enter your courses, exam dates and topics. It builds a revision timetable with spaced reviews that fits into the free time you have each day. You get a daily checklist, a progress bar per course and an `.ics` file for Google Calendar or Outlook.

Making a timetable by hand for five courses takes longer than studying one topic, and with every quiz that moves it has to be done again.

## What it does

- Courses with an exam date and a list of topics
- Mark a topic hard with `!` or easy with `~` at the end of the line; hard topics get more time and more reviews. If you know the time better, write it: `CPU scheduling ! 90m`
- Change a course later, topics with the same name keep their progress
- Move a session to another day. It stays there, and the rest is planned around it
- Share courses, exam dates and topics with classmates through a link. Your progress is not in it
- Free minutes per weekday (for example less on lab days, more on weekends). The plan never goes over them.
- Each topic gets a first study session and then reviews after 1, 3, 7 and 14 days, as long as they fall before the exam
- A "full revision / past paper" block the day before each exam
- Warnings when the plan does not fit, with how many hours are missing
- Today view with a checklist, ticking a session updates progress
- Export to `.ics` (choose the start hour) and import into any calendar app
- Backup and restore as JSON
- Works offline and can be installed to the home screen
- Dark mode follows your system

## How the plan is made

1. Topics of a course are spread over the first 60% of the days left. That leaves room for the reviews after them.
2. Every topic gets a "learn" session (45, 75 or 120 minutes for easy, normal or hard) and up to four reviews at half that length. The gaps are 1, 3, 7 and 14 days, which is the usual spaced repetition pattern. Easy topics skip the last review.
3. A session that is longer than your longest day is split into parts.
4. All sessions are sorted by exam date, so the nearest exam is placed first.
5. Each session goes on its preferred day, or the next day that still has free time, but never on or after the exam day. The full revision goes on the last free day before the exam.
6. Anything that cannot be placed is listed as a warning instead of being squeezed in.

The plan is rebuilt from today every time you open the app, so if you miss a day the remaining sessions move forward. Ticked sessions do not come back, and the next review is counted from the day you really studied, not from the day in the plan.

The logic is in [`planner.js`](planner.js) and has no browser code, so it is tested with Node.

## Run locally

No build step.

```bash
git clone https://github.com/mirmueezakhtar/study-planner
cd study-planner
python -m http.server 8000
```

Open http://localhost:8000.

## Tests

```bash
node --test
```

The tests check that sessions never fall on or after an exam, daily time is never exceeded, reviews come after the first pass, the nearest exam wins when time is short, and the `.ics` output has one event per session.

## Limitations

- Topic order is the order you type them. It does not know that one topic depends on another.
- Moving one session by hand can fill a day above its free time.
- Data stays in one browser. Use the JSON export to move it.

## License

MIT

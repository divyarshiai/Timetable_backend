# KIIT Class Alerts — demo guide

An offline portal for publishing the KIIT timetable and alerting every student and teacher, live, whenever a class changes.

## Run it

You need MongoDB running locally with the `timetable-system` database.

From the repo root:

```bash
npm run seed:demo      # first time only: personas, teachers, 3,660 students, demo history
npm run demo           # builds the portal and serves everything at http://localhost:3000
```

Before every showing, put the demo back to a clean state:

```bash
npm run demo:reset
```

This restores the original timetable, clears changes, alerts, announcements and uploads, and sets the demo clock to **Tue 8 Dec, 7:35 AM**, which is 25 minutes before Aarav's first class.

For development, `npm --prefix portal run dev` serves the portal with hot reload at http://localhost:5173. The API still needs to be running on :3000.

## Demo profiles

The sign-in page shows one-click profiles. These appear only in demo mode, on this machine.

| Profile | Role | What to show |
|---|---|---|
| Timetable Office | Admin | Command centre, upload a timetable, broadcast, explorer (demo clock at `/demo`) |
| Dr. Rakesh Panda | Teacher (T&NM: B1, B8, B16, B25) | Mark a class late, change its room, reschedule or cancel it |
| Dr. Subhashree Mohanty | Teacher (EVS) | A second teacher's view |
| Aarav Mohapatra | Student, B16, Scheme B | Today's countdown, live alerts, week grid |
| Priya Nayak | Student, A1, Scheme A | A second student, Scheme A |

All demo people are made up and use `@demo.kiit.local` addresses. No real emails are sent.

## Suggested 5-minute script

1. **Student view.** Open Aarav in one window. Show the countdown ring to the 8:00 T&NM class, the day timeline and the week grid.
2. **Teacher view.** Open Dr. Rakesh Panda in a second window, side by side. Select the B16 class and choose **Change room**. Pick a free room from the list.
   - Aarav's window gets a toast, a chime and the new room immediately, with no reload.
   - The teacher sees receipts, for example "60 notified · 12 seen". **Undo** puts it back.
3. **Running late / cancel / reschedule.** These work the same way. Reschedule only offers free slots and warns about clashes.
4. **Admin, Command centre.** Shows live classes, rooms in use, today's changes, alerts delivered and the activity feed, all updating as you act.
5. **Upload timetable.** On the demo-file card, click **Use it**. The wizard flags 4 errors and some warnings. Click **Fix all**, review the diff (which classes moved, how many people are affected), then **Publish**. Only the affected students and teachers get a "Your timetable changed" alert.
6. **Broadcast.** Send an announcement to a scheme, a section or everyone, with a live count of how many people will receive it.
7. **Demo clock.** It is not in the menu, so clients only see a normal clock: open `/demo` directly. Jump forward 15 or 30 minutes to show reminders firing: 10 minutes before class for students, 15 minutes before for teachers. Classes turn live, then completed.

Every page has the same KIIT banner header, and a scrolling notice strip under the top bar. The **Notices** page shows exams, events, holidays and campus updates as cards; **Profile** shows the person's details, courses and alert settings.

The top bar also has a dark-mode switch and a **presentation mode** with larger text for a projector.

## Where things are

- Repo root: Express API, Socket.IO, alert and reminder engine, upload pipeline (`services/uploadService.js`), seed script (`scripts/seedDemo.js`).
- `portal/`: React + Vite + Tailwind front end.
- `PORTAL_PLAN.md` (outside the repo, one folder up): the original plan.

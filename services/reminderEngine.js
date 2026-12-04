/**
 * Reminder engine (runs inside the API process).
 * Every few seconds it looks at the time window that passed since the last
 * tick and sends "class starts in N minutes" reminders:
 *   students 10 minutes before, teachers 15 minutes before.
 * Works with the demo clock: jumping forward catches up (max 15 minutes),
 * jumping backward just resets. Each reminder is sent once (dedupeKey).
 */
const clock = require('./clock');
const occurrences = require('./occurrenceService');
const alerts = require('./alertService');
const T = require('./time');

const LEADS = [
  { role: 'student', minutes: Number(process.env.REMINDER_STUDENT_MIN) || 10 },
  { role: 'teacher', minutes: Number(process.env.REMINDER_TEACHER_MIN) || 15 }
];
const MAX_CATCHUP_MS = 15 * 60000;
const TICK_MS = 3000;

let lastTick = null;
let timer = null;
let running = false;
let lastRun = null;
let sentTotal = 0;

async function tick() {
  if (running) return;
  running = true;
  try {
    const now = clock.now();
    let prev = lastTick === null ? now : lastTick;
    if (now < prev) prev = now; // clock moved backwards: start fresh
    if (now - prev > MAX_CATCHUP_MS) prev = now - MAX_CATCHUP_MS;
    lastTick = now;
    if (now === prev) return;

    const maxLead = Math.max(...LEADS.map(l => l.minutes)) * 60000;
    const from = T.dateKeyOf(prev);
    const to = T.dateKeyOf(now + maxLead);
    const occs = await occurrences.getOccurrences({ from, to, includeTeachers: false });

    for (const lead of LEADS) {
      const wStart = prev + lead.minutes * 60000;
      const wEnd = now + lead.minutes * 60000;
      for (const occ of occs) {
        if (occurrences.OFF_STATUSES.has(occ.status)) continue;
        const s = new Date(occ.effectiveStartsAt || occ.startsAt).getTime();
        if (!(s > wStart && s <= wEnd)) continue;
        const audience = alerts.classAudience(occ.courseCode, occ.section);
        const recipients = lead.role === 'student' ? audience.students : audience.teachers;
        if (!recipients.length) continue;
        const r = await alerts.dispatch({
          recipients,
          type: 'reminder',
          severity: occ.status === 'scheduled' ? 'info' : 'warning',
          dedupeKey: `reminder:${occ.id}:${lead.role}`,
          render: () => ({
            title: lead.role === 'teacher'
              ? `${occ.courseCode} · ${occ.section} in ${lead.minutes} min`
              : `${occ.courseCode} in ${lead.minutes} min · ${occ.room ? 'Room ' + occ.room : 'Room TBA'}`,
            body: `${occ.courseName} starts at ${T.fmtTime(s)}${occ.room ? ' in ' + occ.room : ''}${occ.status === 'room_changed' ? ' (room changed)' : ''}.`
          }),
          data: { occurrenceId: occ.id, courseCode: occ.courseCode, section: occ.section, date: occ.date, startsAt: new Date(s).toISOString(), room: occ.room, leadMinutes: lead.minutes }
        });
        sentTotal += r.created;
      }
    }
    lastRun = new Date();
  } catch (e) {
    console.error('Reminder engine tick failed:', e.message);
  } finally {
    running = false;
  }
}

function start() {
  if (timer) return;
  lastTick = clock.now();
  clock.onChange(() => { lastTick = Math.min(lastTick === null ? clock.now() : lastTick, clock.now()); });
  timer = setInterval(tick, TICK_MS);
  console.log(`Reminder engine started (students ${LEADS[0].minutes} min, teachers ${LEADS[1].minutes} min before class)`);
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

function status() {
  return { running: !!timer, lastRun, sentTotal, leads: LEADS };
}

/** Send the reminder for one class right now (demo button) */
async function fireNow(occurrenceId) {
  const occ = await occurrences.getById(occurrenceId);
  if (!occ) return null;
  const audience = alerts.classAudience(occ.courseCode, occ.section);
  const s = new Date(occ.effectiveStartsAt || occ.startsAt).getTime();
  const mins = Math.max(1, Math.round((s - clock.now()) / 60000));
  const stamp = Date.now();
  const r = await alerts.dispatch({
    recipients: [...audience.students, ...audience.teachers],
    type: 'reminder', severity: 'info', dedupeKey: `reminder:${occ.id}:manual:${stamp}`,
    render: p => ({
      title: p.role === 'teacher' ? `${occ.courseCode} · ${occ.section} in ${mins} min` : `${occ.courseCode} in ${mins} min · ${occ.room ? 'Room ' + occ.room : 'Room TBA'}`,
      body: `${occ.courseName} starts at ${T.fmtTime(s)}${occ.room ? ' in ' + occ.room : ''}.`
    }),
    data: { occurrenceId: occ.id, courseCode: occ.courseCode, section: occ.section, date: occ.date, startsAt: new Date(s).toISOString(), room: occ.room, leadMinutes: mins }
  });
  return r;
}

module.exports = { start, stop, status, tick, fireNow };

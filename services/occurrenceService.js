/**
 * Effective classes for dates: the weekly timetable expanded onto real dates,
 * with that date's changes (ClassOverride) applied.
 *
 * Occurrence ids:
 *   "<timetableRowId>_<YYYYMMDD>"  a regular weekly class on a date
 *   "r_<overrideId>"               the new slot of a rescheduled class
 *   "x_<overrideId>"               an extra class
 */
const dir = require('./directory');
const clock = require('./clock');
const T = require('./time');
const N = require('./normalize');
const { ClassOverride } = require('../models/portal');

const OFF_STATUSES = new Set(['cancelled', 'moved_away']);

function iso(d) { return d ? new Date(d).toISOString() : null; }

function actorView(a) {
  return a ? { id: a.id ? String(a.id) : null, name: a.name, role: a.role } : null;
}

function overrideView(o) {
  return {
    id: String(o._id), type: o.type, reason: o.reason || '', lateMinutes: o.lateMinutes || null,
    by: actorView(o.createdBy), at: iso(o.createdAt)
  };
}

function teacherView(courseCode, section) {
  return dir.teachersFor(courseCode, section).map(t => ({ id: t.id, name: t.name, designation: t.designation || null }));
}

function baseOccurrence(row, dateKey) {
  const startsAt = T.atLocal(dateKey, row.time.start.hour, row.time.start.minute);
  const endsAt = T.atLocal(dateKey, row.time.end.hour, row.time.end.minute);
  return {
    id: `${row.id}_${dateKey.replace(/-/g, '')}`,
    kind: 'regular',
    rowId: row.id,
    slotKey: row.slotKey,
    date: dateKey,
    day: row.day,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    courseCode: row.courseCode,
    courseName: row.courseName || row.courseCode,
    section: row.section,
    scheme: row.schema,
    room: row.room || '',
    originalRoom: null,
    note: row.note || null,
    isElective: !!row.isElective,
    status: 'scheduled',
    override: null,
    movedTo: null,
    movedFrom: null
  };
}

function overrideOccurrence(o, kind) {
  const n = o.next || {};
  return {
    id: `${kind === 'extra' ? 'x' : 'r'}_${o._id}`,
    kind,
    rowId: null,
    slotKey: o.slotKey || null,
    date: n.date,
    day: T.weekdayOf(n.date),
    startsAt: iso(n.startsAt),
    endsAt: iso(n.endsAt),
    courseCode: o.courseCode,
    courseName: o.courseName || o.courseCode,
    section: o.section,
    scheme: o.scheme,
    room: n.room || '',
    originalRoom: null,
    note: null,
    isElective: N.electiveGroupOf(o.courseCode) !== null,
    status: kind === 'extra' ? 'extra' : 'rescheduled',
    override: overrideView(o),
    movedTo: null,
    movedFrom: kind === 'extra' ? null : { date: o.date, startsAt: iso(o.original && o.original.startsAt), room: (o.original && o.original.room) || '' }
  };
}

function applyOverride(occ, o) {
  occ.override = overrideView(o);
  switch (o.type) {
    case 'cancelled':
      occ.status = 'cancelled';
      break;
    case 'room_changed':
      occ.status = 'room_changed';
      occ.originalRoom = occ.room;
      occ.room = (o.next && o.next.room) || occ.room;
      break;
    case 'late':
      occ.status = 'late';
      occ.lateMinutes = o.lateMinutes || 0;
      occ.effectiveStartsAt = new Date(new Date(occ.startsAt).getTime() + (o.lateMinutes || 0) * 60000).toISOString();
      break;
    case 'rescheduled':
      occ.status = 'moved_away';
      occ.movedTo = { date: o.next.date, startsAt: iso(o.next.startsAt), endsAt: iso(o.next.endsAt), room: o.next.room || occ.room };
      break;
    default:
      break;
  }
}

function phaseOf(occ, nowMs) {
  if (OFF_STATUSES.has(occ.status)) return 'off';
  const s = new Date(occ.effectiveStartsAt || occ.startsAt).getTime();
  const e = new Date(occ.endsAt).getTime();
  if (nowMs < s) return 'upcoming';
  if (nowMs < e) return 'live';
  return 'completed';
}

/**
 * @param {object} q
 *   from, to       'YYYY-MM-DD'
 *   pairs          Set of "COURSE|SECTION" the viewer attends/teaches (null = everything)
 *   sections       Set of sections to include (admin filter)
 *   room           only classes in this room
 *   includeTeachers attach teacher names (default true)
 */
async function getOccurrences(q) {
  const { from, to } = q;
  const pairs = q.pairs || null;
  const sections = q.sections || null;
  const includeTeachers = q.includeTeachers !== false;
  const wanted = (courseCode, section) => {
    if (sections && !sections.has(section)) return false;
    if (pairs && !pairs.has(dir.pairKey(courseCode, section))) return false;
    return true;
  };

  const dates = T.dateRange(from, to);
  const overrides = await ClassOverride().find({
    status: 'active',
    $or: [{ date: { $gte: from, $lte: to } }, { 'next.date': { $gte: from, $lte: to } }]
  }).lean();

  const bySlotDate = new Map();
  for (const o of overrides) {
    if (o.slotKey) bySlotDate.set(`${o.slotKey}@${o.date}`, o);
  }

  const out = [];
  for (const dateKey of dates) {
    const day = T.weekdayOf(dateKey);
    if (day > 5) continue;
    for (const row of dir.rowsForDay(day)) {
      if (!wanted(row.courseCode, row.section)) continue;
      const occ = baseOccurrence(row, dateKey);
      const o = bySlotDate.get(`${row.slotKey}@${dateKey}`);
      if (o) applyOverride(occ, o);
      out.push(occ);
    }
  }

  for (const o of overrides) {
    if (o.type !== 'rescheduled' && o.type !== 'extra') continue;
    if (!o.next || !o.next.date || o.next.date < from || o.next.date > to) continue;
    if (!wanted(o.courseCode, o.section)) continue;
    out.push(overrideOccurrence(o, o.type === 'extra' ? 'extra' : 'rescheduled'));
  }

  let result = out;
  if (q.room) result = result.filter(o => o.room === q.room || o.originalRoom === q.room);

  const nowMs = clock.now();
  for (const occ of result) {
    occ.phase = phaseOf(occ, nowMs);
    if (includeTeachers) occ.teachers = teacherView(occ.courseCode, occ.section);
  }
  result.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.section.localeCompare(b.section, 'en', { numeric: true }));
  return result;
}

/** Resolve one occurrence by id (with its current override applied) */
async function getById(id) {
  const str = String(id || '');
  if (/^[rx]_[a-f0-9]{24}$/.test(str)) {
    const o = await ClassOverride().findById(str.slice(2)).lean();
    if (!o || o.status !== 'active') return null;
    const occ = overrideOccurrence(o, str[0] === 'x' ? 'extra' : 'rescheduled');
    occ.phase = phaseOf(occ, clock.now());
    occ.teachers = teacherView(occ.courseCode, occ.section);
    occ._override = o;
    return occ;
  }
  const m = /^([a-f0-9]{24})_(\d{4})(\d{2})(\d{2})$/.exec(str);
  if (!m) return null;
  const row = dir.rowById(m[1]);
  if (!row) return null;
  const dateKey = `${m[2]}-${m[3]}-${m[4]}`;
  if (T.weekdayOf(dateKey) !== row.day) return null;
  const occ = baseOccurrence(row, dateKey);
  const o = await ClassOverride().findOne({ status: 'active', slotKey: row.slotKey, date: dateKey }).lean();
  if (o) { applyOverride(occ, o); occ._override = o; }
  occ.phase = phaseOf(occ, clock.now());
  occ.teachers = teacherView(occ.courseCode, occ.section);
  return occ;
}

function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Who/what is busy in [startMs, endMs) on a date, using effective classes.
 * excludeId: ignore this occurrence (the one being moved).
 */
async function busyAt(dateKey, startMs, endMs, excludeId, preloaded) {
  const occs = preloaded || await getOccurrences({ from: dateKey, to: dateKey, includeTeachers: false });
  const rooms = new Set();
  const sections = new Set();
  const pairs = new Set();
  for (const o of occs) {
    if (o.id === excludeId || OFF_STATUSES.has(o.status)) continue;
    const s = new Date(o.effectiveStartsAt || o.startsAt).getTime();
    const e = new Date(o.endsAt).getTime();
    if (!overlaps(s, e, startMs, endMs)) continue;
    if (o.room && !N.isSharedRoom(o.room)) rooms.add(o.room);
    sections.add(o.section);
    pairs.add(dir.pairKey(o.courseCode, o.section));
  }
  return { rooms, sections, pairs };
}

function roomBlock(room) {
  if (/^C15/.test(room)) return 'Campus 15 labs';
  if (/^B-/.test(room)) return 'B block';
  if (/^C\d/.test(room)) return 'Campus C';
  if (/^D\d/.test(room)) return 'D block';
  if (/^E/.test(room)) return 'E block';
  if (/^\d/.test(room)) return 'Rooms 400–500';
  return 'Other';
}

async function freeRooms(dateKey, startMs, endMs, excludeId) {
  const busy = await busyAt(dateKey, startMs, endMs, excludeId);
  return dir.rooms
    .filter(r => !N.isSharedRoom(r) && !busy.rooms.has(r))
    .map(r => ({ room: r, block: roomBlock(r) }));
}

/** Is a teacher (by their pairs) busy in the window? */
function teacherBusy(busy, teacherIds) {
  for (const tid of teacherIds) {
    for (const p of dir.pairsOf(tid)) {
      if (busy.pairs.has(p)) return true;
    }
  }
  return false;
}

/**
 * Slots in the next `days` days where the section, its teachers and at least
 * one room are free. Used by the reschedule / extra-class finder.
 */
async function freeSlots({ section, courseCode, fromDate, days = 7, excludeId, durationMinutes = 60 }) {
  const scheme = dir.schemeOf(section) || 'B';
  const slots = dir.slotsFor(scheme);
  const teacherIds = dir.teachersFor(courseCode, section).map(t => t.id);
  const nowMs = clock.now();
  const out = [];
  for (let i = 0; i < days + 4 && out.length < 40; i++) {
    const dateKey = T.addDays(fromDate, i);
    if (T.weekdayOf(dateKey) > 5) continue;
    const dayOccs = await getOccurrences({ from: dateKey, to: dateKey, includeTeachers: false });
    for (const slot of slots) {
      const [a] = slot.split('-');
      const { hour, minute } = T.parseHHMM(a);
      const startMs = T.atLocal(dateKey, hour, minute).getTime();
      const endMs = startMs + durationMinutes * 60000;
      if (startMs <= nowMs + 15 * 60000) continue;
      const busy = await busyAt(dateKey, startMs, endMs, excludeId, dayOccs);
      if (busy.sections.has(section)) continue;
      if (teacherBusy(busy, teacherIds)) continue;
      const rooms = dir.rooms.filter(r => !N.isSharedRoom(r) && !busy.rooms.has(r));
      if (!rooms.length) continue;
      out.push({ date: dateKey, start: a, startsAt: new Date(startMs).toISOString(), endsAt: new Date(endMs).toISOString(), roomsFree: rooms.length, suggestedRooms: rooms.slice(0, 6) });
    }
  }
  return out;
}

module.exports = { getOccurrences, getById, busyAt, freeRooms, freeSlots, phaseOf, OFF_STATUSES };

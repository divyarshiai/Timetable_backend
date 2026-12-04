/**
 * Timetable upload pipeline: parse -> validate (with one-click fixes) -> diff
 * against the live timetable -> publish (replace the scheme's rows, alert only
 * the people whose classes changed).
 *
 * Accepted files:
 *   1. "List" layout: one row per class with columns Day | Start | End | Section | Course | Room
 *      (this is what "Download current timetable" produces, so the office can edit and re-upload)
 *   2. The original KIIT grid sheets, through the existing excelParser (fallback)
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const ExcelJS = require('exceljs');
const { getTimetableModel } = require('../models/Timetable');
const { UploadBatch } = require('../models/portal');
const N = require('./normalize');
const dir = require('./directory');
const alerts = require('./alertService');
const realtime = require('./realtime');
const clock = require('./clock');

class UploadError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const DAY_NAMES = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_SHORT = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = N.pad2;
const hhmm = t => (t ? `${pad(t.hour)}:${pad(t.minute)}` : '');

function cellText(v) {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map(r => r.text).join('');
    if (v.text) return String(v.text);
    if (v.result != null) return String(v.result);
    if (v instanceof Date) return `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
    return '';
  }
  return String(v);
}

function parseDay(v) {
  const s = String(v || '').replace(/\s+/g, '').toLowerCase();
  if (/^[1-7]$/.test(s)) return Number(s);
  const i = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].findIndex(d => s.startsWith(d));
  return i >= 0 ? i + 1 : null;
}

/** "9", "9:00", "9.00", "09:00 AM", "1:20 PM", Excel fraction -> {hour, minute} */
function parseClock(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') {
    if (v > 0 && v < 1) { const m = Math.round(v * 1440); return { hour: Math.floor(m / 60), minute: m % 60 }; }
    if (v >= 1 && v <= 23) return { hour: Math.floor(v), minute: Math.round((v % 1) * 100) };
    return null;
  }
  const s = String(v).trim().toUpperCase();
  const m = /^(\d{1,2})(?:[:.](\d{1,2}))?\s*(AM|PM)?$/.exec(s);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] || 0);
  if (m[3] === 'PM' && hour < 12) hour += 12;
  if (m[3] === 'AM' && hour === 12) hour = 0;
  // KIIT sheets write afternoon classes as 1.20, 2.00 ... 5.00
  if (!m[3] && hour >= 1 && hour <= 6) hour += 12;
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/* ------------------------------------------------------------------ */
/* Parsing                                                             */
/* ------------------------------------------------------------------ */

async function parseList(workbook) {
  for (const sheet of workbook.worksheets) {
    let headerRow = null;
    let cols = null;
    for (let r = 1; r <= Math.min(10, sheet.rowCount); r++) {
      const vals = Array.from(sheet.getRow(r).values, v => cellText(v).trim().toLowerCase());
      const find = (...keys) => vals.findIndex(v => keys.some(k => v === k || v.startsWith(k)));
      const c = { day: find('day'), start: find('start', 'from', 'time'), end: find('end', 'to'), section: find('section', 'sec'), course: find('course', 'subject'), room: find('room', 'venue') };
      if (c.day > 0 && c.start > 0 && c.section > 0 && c.course > 0) { headerRow = r; cols = c; break; }
    }
    if (!headerRow) continue;
    const entries = [];
    for (let r = headerRow + 1; r <= sheet.rowCount; r++) {
      const row = sheet.getRow(r);
      const raw = k => (cols[k] > 0 ? row.getCell(cols[k]).value : null);
      const txt = k => cellText(raw(k)).trim();
      if (!txt('course') && !txt('section') && !txt('day')) continue;
      entries.push({
        sourceRow: r,
        sourceCell: `${sheet.name}!${r}`,
        rawDay: txt('day'), rawStart: txt('start') || (typeof raw('start') === 'number' ? String(raw('start')) : ''), rawEnd: txt('end'),
        day: parseDay(txt('day')),
        start: parseClock(typeof raw('start') === 'number' ? raw('start') : txt('start')),
        end: parseClock(typeof raw('end') === 'number' ? raw('end') : txt('end')),
        section: txt('section').toUpperCase().replace(/\s+/g, ''),
        courseCode: txt('course'),
        room: txt('room')
      });
    }
    return { layout: 'list', sheet: sheet.name, entries };
  }
  return null;
}

async function parseGrid(buffer, scheme) {
  // The legacy grid parser works on a file path with module-level state.
  const parser = require('../excelParser');
  const tmp = path.join(os.tmpdir(), `tt-upload-${crypto.randomBytes(6).toString('hex')}.xlsx`);
  await fs.promises.writeFile(tmp, buffer, { mode: 0o600 });
  try {
    await parser.loadWorkbook(tmp);
    const names = parser.getSheetNames();
    const sheet = names.find(n => n.toLowerCase().includes(`scheme-${scheme.toLowerCase()}`) || n.toLowerCase().includes(`scheme ${scheme.toLowerCase()}`)) || names[0];
    const list = scheme === 'B' ? await parser.parseTimetableSchemeB(sheet, 'B') : await parser.parseTimetable(sheet, 'A');
    return {
      layout: 'kiit-grid', sheet,
      entries: list.map((e, i) => ({ sourceRow: i + 1, sourceCell: e.sourceCell || `${sheet}`, day: e.day, start: e.time && e.time.start, end: e.time && e.time.end, section: String(e.section || '').toUpperCase(), courseCode: e.courseCode || '', room: e.room || '' }))
    };
  } finally {
    fs.promises.unlink(tmp).catch(() => {});
  }
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

function entryLabel(e) {
  return `${DAY_SHORT[e.day] || e.rawDay || '?'} ${hhmm(e.start) || e.rawStart || '?'} · ${e.section || '?'} · ${e.courseCode || '?'}`;
}

/**
 * Returns { issues, stats }. Each issue: { id, rowId, severity, code, message, fix? }
 * Errors block publishing; warnings don't. Every fixable issue has fix.label.
 */
function validate(entries, scheme) {
  const issues = [];
  const add = (e, severity, code, message, fix) => issues.push({ id: `${code}:${e.id}`, rowId: e.id, row: e.sourceRow, label: entryLabel(e), severity, code, message, fix: fix || null });
  const seen = new Map();
  const bySectionTime = new Map();
  const byRoomTime = new Map();
  const known = new Set(dir.sections || []);

  // The room this class has in the live timetable, else the section's usual room
  const liveRoomFor = e => {
    const rows = (dir.rows || []).filter(r => r.section === e.section && r.room);
    const same = rows.find(r => r.day === e.day && r.courseCode === e.courseCode && e.start && r.time && r.time.start && r.time.start.hour === e.start.hour && r.time.start.minute === e.start.minute);
    if (same) return same.room;
    const count = new Map();
    for (const r of rows) if (!N.isSharedRoom(r.room)) count.set(r.room, (count.get(r.room) || 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([r]) => r)[0] || '';
  };
  for (const e of entries) {
    if (e.dropped) continue;
    if (!e.day || e.day > 5) { add(e, 'error', 'bad_day', `Day "${e.rawDay || e.day || ''}" is not a weekday`, { label: 'Remove this row', action: 'drop' }); continue; }
    if (!e.start) { add(e, 'error', 'bad_time', `Start time "${e.rawStart || ''}" can't be read`, { label: 'Remove this row', action: 'drop' }); continue; }
    if (!e.courseCode) { add(e, 'error', 'no_course', 'Course is empty', { label: 'Remove this row', action: 'drop' }); continue; }
    if (!N.isValidSection(e.section)) { add(e, 'error', 'bad_section', `Section "${e.section || '(empty)'}" doesn't exist`, { label: 'Remove this row', action: 'drop' }); continue; }
    if (N.isCoreSection(e.section) && known.size && !known.has(e.section)) { add(e, 'error', 'unknown_section', `Section ${e.section} isn't in the student list`, { label: 'Remove this row', action: 'drop' }); continue; }
    if (N.isCoreSection(e.section) && e.section[0] !== scheme) { add(e, 'error', 'wrong_scheme', `Section ${e.section} belongs to Scheme ${e.section[0]}, not ${scheme}`, { label: 'Remove this row', action: 'drop' }); continue; }

    const { code } = N.normalizeCourseCode(e.courseCode);
    if (code !== e.courseCode) add(e, 'warning', 'course_alias', `Course "${e.courseCode}" will be saved as "${code}"`, { label: `Rename to ${code}`, action: 'set', field: 'courseCode', value: code });

    const room = N.normalizeRoom(e.room);
    if (e.room && room.problem === 'course_in_room') {
      const prev = liveRoomFor(e);
      add(e, 'warning', 'room_is_course', `Room "${e.room}" looks like a course name`, prev
        ? { label: `Use ${prev} (current room)`, action: 'set', field: 'room', value: prev }
        : { label: 'Clear room (show TBA)', action: 'set', field: 'room', value: '' });
    }
    else if (e.room && room.room && room.room !== e.room.toUpperCase()) add(e, 'warning', 'room_format', `Room "${e.room}" will be saved as "${room.room}"`, { label: `Use ${room.room}`, action: 'set', field: 'room', value: room.room });
    else if (!e.room) add(e, 'warning', 'no_room', 'No room given (students will see TBA)');

    const key = `${e.section}|${e.day}|${hhmm(e.start)}|${code}`;
    if (seen.has(key)) { add(e, 'error', 'duplicate', `Same class listed twice (also row ${seen.get(key).sourceRow})`, { label: 'Remove duplicate', action: 'drop' }); continue; }
    seen.set(key, e);

    const st = `${e.section}|${e.day}|${hhmm(e.start)}`;
    if (N.isCoreSection(e.section)) {
      if (bySectionTime.has(st) && bySectionTime.get(st).code !== code) {
        const other = bySectionTime.get(st);
        add(e, 'error', 'section_clash', `${e.section} already has ${other.code} at this time (row ${other.e.sourceRow})`, { label: 'Keep the first, remove this', action: 'drop' });
        continue;
      }
      bySectionTime.set(st, { code, e });
    }
    const finalRoom = room.room;
    if (finalRoom && !N.isSharedRoom(finalRoom)) {
      const rt = `${finalRoom}|${e.day}|${hhmm(e.start)}`;
      if (byRoomTime.has(rt) && byRoomTime.get(rt).section !== e.section) add(e, 'warning', 'room_clash', `Room ${finalRoom} is also used by ${byRoomTime.get(rt).section} at this time`);
      else byRoomTime.set(rt, e);
    }
  }
  const live = entries.filter(e => !e.dropped);
  const stats = {
    rows: live.length,
    sections: new Set(live.map(e => e.section)).size,
    courses: new Set(live.map(e => N.normalizeCourseCode(e.courseCode).code)).size,
    errors: issues.filter(i => i.severity === 'error').length,
    warnings: issues.filter(i => i.severity === 'warning').length,
    fixable: issues.filter(i => i.fix).length,
    dropped: entries.length - live.length
  };
  return { issues, stats };
}

/** Turn a parsed entry into a Timetable row */
function toRow(e, scheme, batchId) {
  const { code, note } = N.normalizeCourseCode(e.courseCode);
  const room = N.normalizeRoom(e.room);
  const end = e.end || { hour: e.start.hour + 1, minute: e.start.minute };
  const row = {
    day: e.day, time: { start: { hour: e.start.hour, minute: e.start.minute }, end: { hour: end.hour, minute: end.minute } },
    courseCode: code, courseName: N.courseDisplayName(code), room: room.room, schema: scheme, section: e.section,
    isElective: !N.isCoreSection(e.section), electiveGroup: N.electiveGroupOf(e.section), note: [note, room.note].filter(Boolean).join(' · ') || null,
    sourceType: 'upload', sourceSheet: String(batchId), sourceCell: e.sourceCell, semester: 'SPRING-2026'
  };
  row.slotKey = N.slotKeyOf(row);
  return row;
}

/* ------------------------------------------------------------------ */
/* Diff                                                                */
/* ------------------------------------------------------------------ */

function rowKey(r) { return `${r.section}|${r.courseCode}|${r.day}|${hhmm(r.time.start)}`; }
function rowView(r) { return { section: r.section, courseCode: r.courseCode, day: r.day, dayName: DAY_SHORT[r.day], start: hhmm(r.time.start), end: hhmm(r.time.end), room: r.room || '' }; }

async function computeDiff(newRows, scheme) {
  const live = await getTimetableModel().find({ schema: scheme, day: { $gte: 1, $lte: 5 } }).lean();
  const oldMap = new Map(live.map(r => [rowKey(r), r]));
  const newMap = new Map(newRows.map(r => [rowKey(r), r]));
  let added = [], removed = [], changed = [];
  for (const [k, r] of newMap) {
    const o = oldMap.get(k);
    if (!o) added.push(r);
    else if ((o.room || '') !== (r.room || '') || hhmm(o.time.end) !== hhmm(r.time.end)) changed.push({ before: rowView(o), after: rowView(r), fields: [(o.room || '') !== (r.room || '') && 'room', hhmm(o.time.end) !== hhmm(r.time.end) && 'end'].filter(Boolean) });
  }
  for (const [k, o] of oldMap) if (!newMap.has(k)) removed.push(o);

  // Pair a removal with an addition of the same section+course = "moved"
  const moved = [];
  const addPool = [...added];
  removed = removed.filter(o => {
    const i = addPool.findIndex(a => a.section === o.section && a.courseCode === o.courseCode);
    if (i === -1) return true;
    moved.push({ before: rowView(o), after: rowView(addPool[i]) });
    addPool.splice(i, 1);
    return false;
  });
  added = addPool;

  const items = [
    ...moved.map(m => ({ kind: 'moved', ...m })),
    ...changed.map(c => ({ kind: 'changed', ...c })),
    ...added.map(r => ({ kind: 'added', after: rowView(r) })),
    ...removed.map(r => ({ kind: 'removed', before: rowView(r) }))
  ];
  const pairs = new Set(items.map(i => dir.pairKey((i.after || i.before).courseCode, (i.after || i.before).section)));
  const sections = new Set(items.map(i => (i.after || i.before).section));
  const students = new Set();
  const teachers = new Set();
  for (const p of pairs) {
    const [c, s] = p.split('|');
    for (const id of dir.studentsFor(c, s)) students.add(id);
    for (const t of dir.teachersFor(c, s)) teachers.add(t.id);
    // New core classes reach everyone in the section, even before enrolments are updated
    if (N.isCoreSection(s)) for (const id of dir.homeSectionStudents(s)) students.add(id);
  }
  return {
    summary: { moved: moved.length, changed: changed.length, added: added.length, removed: removed.length, total: items.length, sections: sections.size, students: students.size, teachers: teachers.size, liveRows: live.length, newRows: newRows.length },
    sections: [...sections].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })),
    items: items.slice(0, 400)
  };
}

/* ------------------------------------------------------------------ */
/* Batches                                                             */
/* ------------------------------------------------------------------ */

function actorOf(user) {
  return { id: new mongoose.Types.ObjectId(String(user.id || user._id)), model: user.model || 'User', role: user.role, name: user.name || user.username };
}

async function refresh(batch) {
  const { issues, stats } = validate(batch.entries, batch.scheme);
  batch.validation = { issues: issues.slice(0, 500), totalIssues: issues.length };
  batch.stats = { ...stats, layout: batch.layout };
  const okEntries = stats.errors === 0 ? batch.entries.filter(e => !e.dropped) : [];
  batch.diff = okEntries.length ? await computeDiff(okEntries.map(e => toRow(e, batch.scheme, batch._id)), batch.scheme) : {};
  batch.markModified('entries');
  batch.markModified('validation');
  batch.markModified('diff');
  await batch.save();
  return batchView(batch);
}

function batchView(b) {
  return {
    id: String(b._id), status: b.status, scheme: b.scheme, filename: b.filename, layout: b.layout, stats: b.stats,
    issues: (b.validation && b.validation.issues) || [], diff: b.diff || {},
    createdAt: b.createdAt, publishedAt: b.publishedAt, notifiedCount: b.notifiedCount, uploadedBy: b.uploadedBy && b.uploadedBy.name
  };
}

async function createBatch(user, { buffer, filename, scheme }) {
  scheme = String(scheme || '').toUpperCase();
  if (!['A', 'B'].includes(scheme)) throw new UploadError(400, 'Choose Scheme A or B');
  if (!buffer || !buffer.length) throw new UploadError(400, 'The file is empty');
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(buffer); } catch (e) { throw new UploadError(400, 'This is not a readable .xlsx file'); }
  let parsed = await parseList(wb);
  if (!parsed) {
    try { parsed = await parseGrid(buffer, scheme); } catch (e) { throw new UploadError(400, `Couldn't find timetable rows in this file (${e.message})`); }
  }
  if (!parsed.entries.length) throw new UploadError(400, 'No classes found in this file');
  parsed.entries.forEach((e, i) => { e.id = `r${i + 1}`; });
  const batch = await UploadBatch().create({ scheme, filename: String(filename || 'timetable.xlsx').slice(0, 120), layout: parsed.layout, entries: parsed.entries, uploadedBy: actorOf(user) });
  return refresh(batch);
}

async function loadDraft(id) {
  if (!mongoose.isValidObjectId(id)) throw new UploadError(404, 'Upload not found');
  const b = await UploadBatch().findById(id);
  if (!b) throw new UploadError(404, 'Upload not found');
  return b;
}

async function getBatch(id) { return batchView(await loadDraft(id)); }

/** Apply fixes: ids = array of issue ids, or 'all' */
async function applyFixes(id, ids) {
  const b = await loadDraft(id);
  if (b.status !== 'draft') throw new UploadError(400, 'This upload is already published');
  const { issues } = validate(b.entries, b.scheme);
  const pick = ids === 'all' ? issues.filter(i => i.fix) : issues.filter(i => i.fix && ids.includes(i.id));
  const byRow = new Map(b.entries.map(e => [e.id, e]));
  let applied = 0;
  for (const i of pick) {
    const e = byRow.get(i.rowId);
    if (!e) continue;
    if (i.fix.action === 'drop') e.dropped = true;
    else if (i.fix.action === 'set') e[i.fix.field] = i.fix.value;
    applied++;
  }
  const view = await refresh(b);
  return { ...view, applied };
}

async function publish(id, user) {
  const b = await loadDraft(id);
  if (b.status !== 'draft') throw new UploadError(400, 'This upload is already published');
  const { stats } = validate(b.entries, b.scheme);
  if (stats.errors) throw new UploadError(400, `Fix the ${stats.errors} blocking error${stats.errors > 1 ? 's' : ''} first`);
  const rows = b.entries.filter(e => !e.dropped).map(e => toRow(e, b.scheme, b._id));
  const diff = await computeDiff(rows, b.scheme);
  const Timetable = getTimetableModel();

  // Replace the scheme's rows atomically (replica set) and keep the old ones for rollback
  const session = await mongoose.startSession();
  let previous = [];
  try {
    await session.withTransaction(async () => {
      previous = await Timetable.find({ schema: b.scheme }).session(session).lean();
      await Timetable.deleteMany({ schema: b.scheme }, { session });
      await Timetable.insertMany(rows, { session });
    });
  } finally {
    await session.endSession();
  }
  await UploadBatch().updateOne({ _id: b._id }, { $set: { status: 'published', publishedAt: new Date(clock.now()), publishedBy: actorOf(user), diff, replacedSnapshot: previous } });
  await UploadBatch().updateMany({ scheme: b.scheme, status: 'draft', _id: { $ne: b._id } }, { $set: { status: 'discarded' } });

  await dir.reload();
  realtime.refreshRooms();

  // Personal "your timetable changed" alerts, only for people whose classes changed
  const perPerson = new Map();
  for (const it of diff.items) {
    const v = it.after || it.before;
    const ids = new Set([...dir.studentsFor(v.courseCode, v.section), ...dir.teachersFor(v.courseCode, v.section).map(t => t.id)]);
    if (N.isCoreSection(v.section)) for (const s of dir.homeSectionStudents(v.section)) ids.add(s);
    for (const pid of ids) {
      if (!perPerson.has(pid)) perPerson.set(pid, []);
      perPerson.get(pid).push(it);
    }
  }
  const describe = it => {
    const a = it.after, o = it.before;
    if (it.kind === 'moved') return `${a.courseCode} moved ${o.dayName} ${o.start} → ${a.dayName} ${a.start}${a.room ? ` (${a.room})` : ''}`;
    if (it.kind === 'changed') return `${a.courseCode} ${a.dayName} ${a.start}: room ${o.room || 'TBA'} → ${a.room || 'TBA'}`;
    if (it.kind === 'added') return `New: ${a.courseCode} ${a.dayName} ${a.start}${a.room ? ` in ${a.room}` : ''}`;
    return `Removed: ${o.courseCode} ${o.dayName} ${o.start}`;
  };
  const recipients = [...perPerson.keys()];
  const result = await alerts.dispatch({
    recipients, type: 'timetable_updated', severity: 'warning', dedupeKey: `publish:${b._id}`,
    render: p => {
      const list = perPerson.get(String(p.id || p._id)) || [];
      return { title: `Your timetable changed · ${list.length} update${list.length > 1 ? 's' : ''}`, body: list.slice(0, 3).map(describe).join(' · ') + (list.length > 3 ? ` · +${list.length - 3} more` : '') };
    },
    data: { uploadId: String(b._id), scheme: b.scheme }
  });
  await UploadBatch().updateOne({ _id: b._id }, { $set: { notifiedCount: recipients.length } });

  realtime.toAll('timetable:published', { scheme: b.scheme, uploadId: String(b._id), sections: diff.sections });
  for (const s of diff.sections) realtime.toSection(s, 'occurrence:changed', { section: s, type: 'published' });
  realtime.toRole('admin', 'activity', { id: `p_${b._id}`, kind: 'publish', title: `Scheme ${b.scheme} timetable published`, reason: `${diff.summary.total} changes · ${diff.summary.sections} sections`, audience: recipients.length, by: { name: user.name || user.username, role: user.role }, at: new Date(clock.now()).toISOString() });
  return { id: String(b._id), scheme: b.scheme, summary: diff.summary, notified: result.created, recipients: recipients.length };
}

async function discard(id) {
  const b = await loadDraft(id);
  if (b.status !== 'draft') throw new UploadError(400, 'Only drafts can be discarded');
  b.status = 'discarded';
  await b.save();
  return { id: String(b._id), status: 'discarded' };
}

async function list(limit = 10) {
  const l = await UploadBatch().find({ status: { $ne: 'discarded' } }, { entries: 0, validation: 0 }).sort({ createdAt: -1 }).limit(limit).lean();
  return l.map(b => ({ id: String(b._id), status: b.status, scheme: b.scheme, filename: b.filename, stats: b.stats, summary: b.diff && b.diff.summary, createdAt: b.createdAt, publishedAt: b.publishedAt, notifiedCount: b.notifiedCount, by: b.publishedBy ? b.publishedBy.name : b.uploadedBy && b.uploadedBy.name }));
}

/** Current scheme timetable as a "list" layout workbook (edit and re-upload) */
async function exportScheme(scheme) {
  scheme = String(scheme || '').toUpperCase();
  if (!['A', 'B'].includes(scheme)) throw new UploadError(400, 'Choose Scheme A or B');
  const rows = await getTimetableModel().find({ schema: scheme, day: { $gte: 1, $lte: 5 } }).lean();
  rows.sort((a, b) => a.section.localeCompare(b.section, 'en', { numeric: true }) || a.day - b.day || a.time.start.hour * 60 + a.time.start.minute - (b.time.start.hour * 60 + b.time.start.minute));
  return buildWorkbook(rows.map(r => ({ day: r.day, start: r.time.start, end: r.time.end, section: r.section, courseCode: r.courseCode, room: r.room || '' })), scheme);
}

async function buildWorkbook(list, scheme) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'KIIT Class Alerts';
  const ws = wb.addWorksheet(`Scheme-${scheme}`);
  ws.columns = [
    { header: 'Day', key: 'day', width: 12 }, { header: 'Start', key: 'start', width: 9 }, { header: 'End', key: 'end', width: 9 },
    { header: 'Section', key: 'section', width: 10 }, { header: 'Course', key: 'course', width: 28 }, { header: 'Room', key: 'room', width: 16 }
  ];
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F46E5' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (const r of list) ws.addRow({ day: typeof r.day === 'number' ? DAY_NAMES[r.day] : r.day, start: typeof r.start === 'object' ? hhmm(r.start) : r.start, end: r.end && typeof r.end === 'object' ? hhmm(r.end) : (r.end || ''), section: r.section, course: r.courseCode, room: r.room });
  ws.autoFilter = { from: 'A1', to: 'F1' };
  return wb.xlsx.writeBuffer();
}


/**
 * Demo helper: the live Scheme timetable with a few realistic edits
 * (5 room changes, 1 moved class) plus 4 mistakes for the validator to catch
 * and 3 small issues it can auto-fix.
 */
async function demoFile(scheme) {
  scheme = String(scheme || 'B').toUpperCase();
  const rows = await getTimetableModel().find({ schema: scheme, day: { $gte: 1, $lte: 5 } }).lean();
  rows.sort((a, b) => a.section.localeCompare(b.section, 'en', { numeric: true }) || a.day - b.day || a.time.start.hour - b.time.start.hour || a.time.start.minute - b.time.start.minute);
  const list = rows.map(r => ({ day: r.day, start: r.time.start, end: r.time.end, section: r.section, courseCode: r.courseCode, room: r.room || '' }));
  const used = new Set(list.map(r => `${r.room}|${r.day}|${hhmm(r.start)}`));
  const freeRoom = (r, avoid) => (dir.rooms.filter(x => !N.isSharedRoom(x) && /^[A-Z]-?\d/.test(x)).find(x => x !== r.room && x !== avoid && !used.has(`${x}|${r.day}|${hhmm(r.start)}`)));
  const core = s => list.filter(r => r.section === s);
  const prefix = scheme;
  // 5 room changes
  for (const n of [2, 4, 6, 8, 10]) {
    const r = core(`${prefix}${n}`).find(x => x.room);
    if (!r) continue;
    const nr = freeRoom(r);
    if (nr) { used.add(`${nr}|${r.day}|${hhmm(r.start)}`); r.room = nr; }
  }
  // 1 moved class: first class of section 12 on day 2 moves to a free slot of that section on day 3
  const sec = `${prefix}12`;
  const mover = core(sec).find(r => r.day === 2);
  if (mover) {
    const busy = new Set(core(sec).filter(r => r.day === 3).map(r => hhmm(r.start)));
    const target = ['11:20', '14:00', '15:00', '10:20', '12:20'].find(t => !busy.has(t));
    if (target) { const [h, m] = target.split(':').map(Number); mover.day = 3; mover.start = { hour: h, minute: m }; mover.end = { hour: h + 1, minute: m }; }
  }
  // Auto-fixable warnings
  const tnm = list.find(r => r.courseCode === 'T&NM' && r.section === `${prefix}3`); if (tnm) tnm.courseCode = 'T & NM';
  const c = list.find(r => /^C\d+$/.test(r.room)); if (c) c.room = c.room.replace(/^C/, 'C-');
  const phyRoom = list.find(r => r.section === `${prefix}7` && r.room); if (phyRoom) phyRoom.room = 'PHY';
  // 4 mistakes
  const base = list.find(r => r.section === `${prefix}5`);
  const out = [...list];
  if (base) {
    out.push({ ...base, section: `${prefix}99` });                                   // section that doesn't exist
    out.push({ ...base });                                                          // duplicate row
    out.push({ ...base, day: 'Saturday' });                                         // not a weekday
    const other = list.find(r => r.section === `${prefix}5` && r.courseCode !== base.courseCode);
    if (other) out.push({ ...base, courseCode: other.courseCode });                 // two courses at once
  }
  return buildWorkbook(out, scheme);
}

module.exports = { demoFile, UploadError, createBatch, getBatch, applyFixes, publish, discard, list, exportScheme, buildWorkbook, validate, parseClock };

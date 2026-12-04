/**
 * Class changes made by teachers (their own classes) and admins (any class):
 * cancel, change room, running late, reschedule, extra class, undo.
 * Every change is saved as a ClassOverride and alerts go out immediately.
 */
const mongoose = require('mongoose');
const { ClassOverride } = require('../models/portal');
const occurrences = require('./occurrenceService');
const alerts = require('./alertService');
const realtime = require('./realtime');
const dir = require('./directory');
const clock = require('./clock');
const T = require('./time');
const N = require('./normalize');

class ChangeError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra || {};
  }
}

function actorOf(user) {
  return { id: new mongoose.Types.ObjectId(String(user._id || user.id)), model: user.model || (user.role === 'admin' ? 'User' : 'Student'), role: user.role, name: user.name || user.username };
}

function canEdit(user, courseCode, section) {
  if (user.role === 'admin') return true;
  if (user.role !== 'teacher') return false;
  return dir.pairsOf(user.id || user._id).has(dir.pairKey(courseCode, section));
}

async function loadEditable(occurrenceId, user) {
  const occ = await occurrences.getById(occurrenceId);
  if (!occ) throw new ChangeError(404, 'Class not found');
  if (!canEdit(user, occ.courseCode, occ.section)) throw new ChangeError(403, 'You can only change classes you teach');
  return occ;
}

function assertNotOver(occ, graceMinutes = 0) {
  const startMs = new Date(occ.startsAt).getTime();
  if (startMs + graceMinutes * 60000 <= clock.now()) throw new ChangeError(400, 'This class has already started or finished');
}

/** Validate and normalise a room typed by a user */
function cleanRoom(room) {
  if (typeof room !== 'string' || !/^[A-Za-z0-9 \-&()/.]{1,30}$/.test(room.trim())) throw new ChangeError(400, 'Enter a valid room');
  return N.normalizeRoom(room).room || room.trim().toUpperCase();
}

/** Check a target slot: section, its teachers and the room must be free */
async function checkSlot({ section, courseCode, dateKey, startMs, endMs, room, excludeId }) {
  const busy = await occurrences.busyAt(dateKey, startMs, endMs, excludeId);
  const conflicts = [];
  if (busy.sections.has(section)) conflicts.push({ type: 'section', message: `${section} already has a class then` });
  for (const t of dir.teachersFor(courseCode, section)) {
    for (const p of dir.pairsOf(t.id)) {
      if (busy.pairs.has(p) && p !== dir.pairKey(courseCode, section)) {
        conflicts.push({ type: 'teacher', message: `${t.name} is teaching ${p.replace('|', ' · ')} then` });
        break;
      }
    }
  }
  if (room && !N.isSharedRoom(room) && busy.rooms.has(room)) conflicts.push({ type: 'room', message: `Room ${room} is occupied then` });
  return conflicts;
}

/** Retire any active override on this occurrence so the new one can take its place */
async function supersedeExisting(occ) {
  if (occ.kind !== 'regular' || !occ._override) return;
  await ClassOverride().updateOne({ _id: occ._override._id }, { $set: { status: 'superseded' } });
}

async function finish(override, occ, user, version) {
  const result = await alerts.notifyChange(override, occ, user, { version });
  return { override: { id: String(override._id), type: override.type, version: override.version || 1 }, notified: result };
}

function baseDoc(occ, user, type, reason) {
  return {
    type, status: 'active',
    slotKey: occ.slotKey, date: occ.date, scheme: occ.scheme, section: occ.section,
    courseCode: occ.courseCode, courseName: occ.courseName,
    original: { startsAt: new Date(occ.startsAt), endsAt: new Date(occ.endsAt), room: occ.room },
    reason: (reason || '').trim().slice(0, 300),
    createdBy: actorOf(user)
  };
}

async function cancel(occurrenceId, user, { reason } = {}) {
  const occ = await loadEditable(occurrenceId, user);
  assertNotOver(occ);
  if (occ.status === 'cancelled') throw new ChangeError(400, 'Already cancelled');
  if (occ.kind !== 'regular') {
    // Cancelling an extra / moved class removes it
    const o = await ClassOverride().findByIdAndUpdate(occ._override._id, { $set: { status: 'reverted', revertedBy: actorOf(user), revertedAt: new Date(clock.now()), reason: reason || occ._override.reason } }, { new: true }).lean();
    const view = { ...o, type: 'cancelled' };
    return finish(view, occ, user, (o.version || 1) + 100);
  }
  await supersedeExisting(occ);
  const o = await ClassOverride().create(baseDoc(occ, user, 'cancelled', reason));
  return finish(o.toObject(), occ, user, 1);
}

async function changeRoom(occurrenceId, user, { room, reason } = {}) {
  const occ = await loadEditable(occurrenceId, user);
  assertNotOver(occ, 10);
  const newRoom = cleanRoom(room);
  if (!newRoom) throw new ChangeError(400, 'Room is required');
  if (newRoom === occ.room) throw new ChangeError(400, 'That is already the room');
  const startMs = new Date(occ.startsAt).getTime();
  const endMs = new Date(occ.endsAt).getTime();
  const busy = await occurrences.busyAt(occ.date, startMs, endMs, occ.id);
  if (!N.isSharedRoom(newRoom) && busy.rooms.has(newRoom)) throw new ChangeError(409, `Room ${newRoom} is occupied then`, { conflicts: [{ type: 'room', message: `Room ${newRoom} is occupied then` }] });

  if (occ.kind !== 'regular') {
    const o = await ClassOverride().findByIdAndUpdate(occ._override._id, { $set: { 'next.room': newRoom }, $inc: { version: 1 } }, { new: true }).lean();
    const view = { ...o, type: 'room_changed', next: { ...o.next, room: newRoom } };
    return finish(view, occ, user, o.version);
  }
  await supersedeExisting(occ);
  const doc = baseDoc(occ, user, 'room_changed', reason);
  doc.next = { date: occ.date, startsAt: new Date(occ.startsAt), endsAt: new Date(occ.endsAt), room: newRoom };
  const o = await ClassOverride().create(doc);
  return finish(o.toObject(), occ, user, 1);
}

async function runningLate(occurrenceId, user, { minutes, reason } = {}) {
  const occ = await loadEditable(occurrenceId, user);
  assertNotOver(occ, 10);
  const m = Math.round(Number(minutes));
  if (![5, 10, 15, 20].includes(m)) throw new ChangeError(400, 'Late by 5, 10, 15 or 20 minutes');
  if (occ.kind !== 'regular') throw new ChangeError(400, 'Use reschedule for this class');
  await supersedeExisting(occ);
  const doc = baseDoc(occ, user, 'late', reason);
  doc.lateMinutes = m;
  const o = await ClassOverride().create(doc);
  return finish(o.toObject(), occ, user, 1);
}

function slotTimes(dateKey, start, durationMinutes) {
  const t = T.parseHHMM(start);
  if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) throw new ChangeError(400, 'Date (YYYY-MM-DD) and start time (HH:MM) are required');
  if (T.weekdayOf(dateKey) > 5) throw new ChangeError(400, 'Classes run Monday to Friday');
  const startsAt = T.atLocal(dateKey, t.hour, t.minute);
  const endsAt = new Date(startsAt.getTime() + durationMinutes * 60000);
  if (startsAt.getTime() <= clock.now()) throw new ChangeError(400, 'Pick a time in the future');
  return { startsAt, endsAt };
}

async function reschedule(occurrenceId, user, { date, start, room, reason, force } = {}) {
  const occ = await loadEditable(occurrenceId, user);
  assertNotOver(occ);
  const duration = Math.round((new Date(occ.endsAt) - new Date(occ.startsAt)) / 60000) || 60;
  const { startsAt, endsAt } = slotTimes(date, start, duration);
  const newRoom = room ? cleanRoom(room) : occ.room;
  const conflicts = await checkSlot({ section: occ.section, courseCode: occ.courseCode, dateKey: date, startMs: startsAt.getTime(), endMs: endsAt.getTime(), room: newRoom, excludeId: occ.id });
  if (conflicts.length && !(force && user.role === 'admin')) throw new ChangeError(409, conflicts[0].message, { conflicts });

  if (occ.kind !== 'regular') {
    const o = await ClassOverride().findByIdAndUpdate(occ._override._id, { $set: { next: { date, startsAt, endsAt, room: newRoom } }, $inc: { version: 1 } }, { new: true }).lean();
    return finish({ ...o, type: occ.kind === 'extra' ? 'extra' : 'rescheduled' }, occ, user, o.version);
  }
  await supersedeExisting(occ);
  const doc = baseDoc(occ, user, 'rescheduled', reason);
  doc.next = { date, startsAt, endsAt, room: newRoom };
  const o = await ClassOverride().create(doc);
  return finish(o.toObject(), occ, user, 1);
}

async function extraClass(user, { section, courseCode, date, start, durationMinutes = 60, room, reason, force } = {}) {
  const sec = String(section || '').toUpperCase();
  const code = String(courseCode || '').toUpperCase();
  if (!sec || !code) throw new ChangeError(400, 'Section and course are required');
  if (!canEdit(user, code, sec)) throw new ChangeError(403, 'You can only add classes for sections you teach');
  const row = dir.rows.find(r => r.section === sec && r.courseCode === code);
  if (!row) throw new ChangeError(400, `${code} is not taught to ${sec}`);
  const { startsAt, endsAt } = slotTimes(date, start, Math.min(180, Math.max(30, Number(durationMinutes) || 60)));
  const newRoom = room ? cleanRoom(room) : '';
  const conflicts = await checkSlot({ section: sec, courseCode: code, dateKey: date, startMs: startsAt.getTime(), endMs: endsAt.getTime(), room: newRoom });
  if (conflicts.length && !(force && user.role === 'admin')) throw new ChangeError(409, conflicts[0].message, { conflicts });
  const o = await ClassOverride().create({
    type: 'extra', status: 'active', slotKey: null, date, scheme: row.schema, section: sec,
    courseCode: code, courseName: row.courseName, next: { date, startsAt, endsAt, room: newRoom },
    reason: (reason || '').trim().slice(0, 300), createdBy: actorOf(user)
  });
  const occ = await occurrences.getById(`x_${o._id}`);
  return finish(o.toObject(), occ, user, 1);
}

/** Undo a change: the class goes back to its normal slot */
async function revert(overrideId, user) {
  if (!/^[a-f0-9]{24}$/.test(String(overrideId))) throw new ChangeError(404, 'Change not found');
  const o = await ClassOverride().findById(overrideId).lean();
  if (!o || o.status !== 'active') throw new ChangeError(404, 'Change not found or already undone');
  if (!canEdit(user, o.courseCode, o.section)) throw new ChangeError(403, 'You can only undo changes to your classes');
  await ClassOverride().updateOne({ _id: o._id }, { $set: { status: 'reverted', revertedBy: actorOf(user), revertedAt: new Date(clock.now()) } });

  const startsAt = (o.original && o.original.startsAt) || (o.next && o.next.startsAt);
  const occView = { id: o.slotKey ? null : `x_${o._id}`, courseCode: o.courseCode, section: o.section, date: o.date, startsAt: new Date(startsAt).toISOString(), room: (o.original && o.original.room) || '' };
  const { students, teachers } = alerts.classAudience(o.courseCode, o.section);
  const recipients = [...students, ...teachers].filter(id => id !== String(user.id || user._id));
  const isExtra = o.type === 'extra';
  const result = await alerts.dispatch({
    recipients,
    type: isExtra ? 'cancelled' : 'restored',
    severity: 'info',
    dedupeKey: `revert:${o._id}`,
    render: person => {
      const subject = person.role === 'teacher' ? `${o.courseCode} · ${o.section}` : o.courseCode;
      return isExtra
        ? { title: `Extra class withdrawn: ${subject}`, body: `${T.fmtDay(startsAt)}, ${T.fmtTime(startsAt)} will not happen.` }
        : { title: `${subject} back to normal`, body: `${T.fmtDay(startsAt)}, ${T.fmtTime(startsAt)} in ${occView.room || 'TBA'} as originally scheduled.` };
    },
    data: { overrideId: String(o._id), courseCode: o.courseCode, section: o.section, date: o.date, changeType: 'restored' }
  });
  realtime.toSection(o.section, 'occurrence:changed', { section: o.section, date: o.date, overrideId: String(o._id), type: 'restored' });
  realtime.toRole('admin', 'activity', { id: `rv_${o._id}`, kind: 'change', type: 'restored', courseCode: o.courseCode, section: o.section, by: { name: user.name, role: user.role }, at: new Date(clock.now()).toISOString(), audience: recipients.length });
  return { reverted: String(o._id), notified: result };
}

module.exports = { ChangeError, canEdit, cancel, changeRoom, runningLate, reschedule, extraClass, revert, checkSlot };

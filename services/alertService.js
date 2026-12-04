/**
 * Alerts: save one Notification per recipient (idempotent by dedupeKey),
 * then push the new ones over Socket.IO. Email is optional and off unless
 * SendGrid is configured AND the address is allowlisted.
 */
const mongoose = require('mongoose');
const { Notification } = require('../models/portal');
const dir = require('./directory');
const realtime = require('./realtime');
const T = require('./time');
const clock = require('./clock');

function notificationView(n) {
  return {
    id: String(n._id), type: n.type, severity: n.severity, title: n.title, body: n.body,
    data: n.data || {}, readAt: n.readAt, ackAt: n.ackAt, createdAt: n.createdAt
  };
}

/**
 * @param {object} p
 *   recipients  array of person ids (students/teachers/admins)
 *   type, severity, dedupeKey
 *   render(person) -> { title, body }   role-aware wording
 *   data        extra payload stored on the notification
 *   createdAt   optional (seed uses past times)
 * @returns {{ created: number, byRole: object }}
 */
async function dispatch(p) {
  const ids = [...new Set((p.recipients || []).map(String))];
  if (!ids.length) return { created: 0, byRole: {} };
  const ops = [];
  const stamp = new Date(clock.now());
  const meta = new Map();
  for (const id of ids) {
    const person = dir.person(id);
    if (!person) continue;
    const { title, body } = p.render(person);
    meta.set(id, person);
    const doc = {
      recipient: new mongoose.Types.ObjectId(id),
      recipientModel: person.model,
      recipientRole: person.role,
      type: p.type,
      severity: p.severity || 'info',
      title, body,
      data: p.data || {},
      dedupeKey: p.dedupeKey,
      readAt: p.readAt || null,
      seedTag: p.seedTag || null
    };
    doc.createdAt = p.createdAt || stamp; doc.updatedAt = doc.createdAt;
    ops.push({ updateOne: { filter: { recipient: doc.recipient, dedupeKey: doc.dedupeKey }, update: { $setOnInsert: doc }, upsert: true } });
  }
  if (!ops.length) return { created: 0, byRole: {} };

  const res = await Notification().bulkWrite(ops, { ordered: false, timestamps: false });
  const upserted = Object.values(res.upsertedIds || {}).map(String);
  const byRole = {};
  if (upserted.length && !p.silent) {
    const docs = await Notification().find({ _id: { $in: upserted } }).lean();
    for (const n of docs) {
      byRole[n.recipientRole] = (byRole[n.recipientRole] || 0) + 1;
      realtime.toUser(String(n.recipient), 'notification:new', notificationView(n));
    }
  } else {
    for (const id of ids) {
      const r = meta.get(id) && meta.get(id).role;
      if (r) byRole[r] = (byRole[r] || 0) + 0;
    }
  }
  return { created: upserted.length, byRole };
}

/** Recipients of a class (students in that course+section, its teachers) */
function classAudience(courseCode, section) {
  const students = dir.studentsFor(courseCode, section);
  const teachers = dir.teachersFor(courseCode, section).map(t => t.id);
  return { students, teachers };
}

function when(occ) {
  return `${T.fmtDay(occ.startsAt)}, ${T.fmtTime(occ.startsAt)}`;
}

/** Wording for class-change alerts, per recipient role */
function renderChange(override, occ, actorName) {
  const course = occ.courseCode;
  const reason = override.reason ? ` Reason: ${override.reason}.` : '';
  return person => {
    const forTeacher = person.role === 'teacher';
    const subject = forTeacher ? `${course} · ${occ.section}` : course;
    switch (override.type) {
      case 'cancelled':
        return { title: `${subject} cancelled`, body: `${when(occ)} class is cancelled${forTeacher ? '' : ` by ${actorName}`}.${reason}` };
      case 'room_changed':
        return { title: `${subject}: room changed to ${override.next.room}`, body: `${when(occ)} · ${occ.room || 'TBA'} → ${override.next.room}.${reason}` };
      case 'late':
        return { title: `${subject} starts ${override.lateMinutes} min late`, body: `${when(occ)} class now starts at ${T.fmtTime(new Date(new Date(occ.startsAt).getTime() + override.lateMinutes * 60000))}.${reason}` };
      case 'rescheduled':
        return { title: `${subject} rescheduled`, body: `Moved from ${when(occ)} to ${T.fmtDay(override.next.startsAt)}, ${T.fmtTime(override.next.startsAt)} in ${override.next.room || occ.room || 'TBA'}.${reason}` };
      case 'extra':
        return { title: `Extra class: ${subject}`, body: `${T.fmtDay(override.next.startsAt)}, ${T.fmtTime(override.next.startsAt)} in ${override.next.room || 'TBA'}.${reason}` };
      default:
        return { title: `${subject} updated`, body: when(occ) };
    }
  };
}

const TYPE_FOR = { cancelled: 'cancelled', room_changed: 'room_changed', late: 'late', rescheduled: 'rescheduled', extra: 'extra_class' };

/** Alert everyone affected by a class change, and tell clients to refresh */
async function notifyChange(override, occ, actor, opts = {}) {
  const { students, teachers } = classAudience(override.courseCode, override.section);
  const startsSoon = new Date(occ.startsAt).getTime() - clock.now() < 2 * 3600 * 1000;
  const severity = override.type === 'cancelled' || (startsSoon && override.type !== 'extra') ? 'critical' : 'warning';
  const recipients = [...students, ...teachers].filter(id => id !== (actor && actor.id));
  const result = await dispatch({
    recipients,
    type: TYPE_FOR[override.type] || 'system',
    severity,
    dedupeKey: `override:${override._id}:${opts.version || 1}`,
    render: renderChange(override, occ, actor ? actor.name : 'the teacher'),
    data: {
      overrideId: String(override._id), occurrenceId: occ.id, courseCode: occ.courseCode, section: occ.section,
      date: occ.date, startsAt: occ.startsAt, changeType: override.type
    },
    createdAt: opts.createdAt,
    readAt: opts.readAt,
    seedTag: opts.seedTag,
    silent: opts.silent
  });
  if (!opts.silent) {
    realtime.toSection(override.section, 'occurrence:changed', { section: override.section, date: occ.date, overrideId: String(override._id), type: override.type });
    realtime.toRole('admin', 'activity', activityView(override, occ, actor, students.length + teachers.length));
  }
  return { ...result, students: students.length, teachers: teachers.length };
}

function activityView(override, occ, actor, audience) {
  return {
    id: String(override._id), kind: 'change', type: override.type, courseCode: occ.courseCode, section: occ.section,
    room: occ.room, newRoom: override.next && override.next.room, startsAt: occ.startsAt,
    newStartsAt: override.next && override.next.startsAt, lateMinutes: override.lateMinutes,
    by: actor ? { name: actor.name, role: actor.role } : null, audience, at: new Date(clock.now()).toISOString(), reason: override.reason || ''
  };
}

/** Delivery receipts for a class change: notified / seen */
async function receipts(overrideId) {
  const [notified, seen] = await Promise.all([
    Notification().countDocuments({ 'data.overrideId': String(overrideId) }),
    Notification().countDocuments({ 'data.overrideId': String(overrideId), readAt: { $ne: null } })
  ]);
  return { notified, seen };
}

module.exports = { dispatch, notifyChange, classAudience, notificationView, receipts, activityView, renderChange };

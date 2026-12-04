/**
 * Admin broadcasts: resolve an audience, save an Announcement, alert everyone
 * in it, and optionally cancel the audience's classes in a time window.
 */
const mongoose = require('mongoose');
const { Announcement, ClassOverride } = require('../models/portal');
const dir = require('./directory');
const alerts = require('./alertService');
const realtime = require('./realtime');
const occurrences = require('./occurrenceService');
const T = require('./time');
const clock = require('./clock');

class BroadcastError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/** -> { students: Set, teachers: Set, sections: Set|null } */
function resolveAudience(audience = {}) {
  const type = audience.type || 'all';
  const students = new Set();
  const teachers = new Set();
  let sections = null;

  const addPairs = match => {
    for (const [id, p] of dir.people) {
      if (p.role !== 'student' && p.role !== 'teacher') continue;
      for (const pair of dir.pairsOf(id)) {
        const [course, section] = pair.split('|');
        if (match(course, section)) { (p.role === 'student' ? students : teachers).add(id); break; }
      }
    }
  };

  if (type === 'all') {
    for (const [id, p] of dir.people) {
      if (p.role === 'student') students.add(id);
      if (p.role === 'teacher') teachers.add(id);
    }
  } else if (type === 'teachers') {
    for (const [id, p] of dir.people) if (p.role === 'teacher') teachers.add(id);
  } else if (type === 'scheme') {
    const scheme = String(audience.scheme || '').toUpperCase();
    if (!['A', 'B'].includes(scheme)) throw new BroadcastError(400, 'Choose scheme A or B');
    sections = new Set(dir.sections.filter(s => dir.schemeOf(s) === scheme));
    addPairs((c, s) => sections.has(s));
  } else if (type === 'sections') {
    const list = (audience.sections || []).map(s => String(s).toUpperCase()).filter(Boolean);
    if (!list.length) throw new BroadcastError(400, 'Pick at least one section');
    sections = new Set(list);
    addPairs((c, s) => sections.has(s));
  } else if (type === 'course') {
    const code = String(audience.courseCode || '').toUpperCase();
    if (!code) throw new BroadcastError(400, 'Pick a course');
    addPairs(c => c === code);
    sections = new Set(dir.rows.filter(r => r.courseCode === code).map(r => r.section));
  } else {
    throw new BroadcastError(400, 'Unknown audience');
  }
  return { students, teachers, sections };
}

function previewCount(audience) {
  const a = resolveAudience(audience);
  return { students: a.students.size, teachers: a.teachers.size, total: a.students.size + a.teachers.size };
}

const CATEGORIES = ['general', 'exam', 'event', 'holiday', 'academic', 'facility'];

async function send(user, { title, body, severity = 'info', category = 'general', audience = { type: 'all' }, cancelWindow, pinned } = {}) {
  const t = String(title || '').trim();
  if (!t) throw new BroadcastError(400, 'Title is required');
  if (!['info', 'warning', 'critical'].includes(severity)) throw new BroadcastError(400, 'Invalid priority');
  const a = resolveAudience(audience);
  const actor = { id: new mongoose.Types.ObjectId(String(user.id || user._id)), model: user.model || 'User', role: user.role, name: user.name || user.username };

  const ann = await Announcement().create({
    title: t.slice(0, 140), body: String(body || '').trim().slice(0, 1000), severity,
    category: CATEGORIES.includes(category) ? category : 'general',
    audience: { type: audience.type || 'all', scheme: audience.scheme, sections: audience.sections, courseCode: audience.courseCode },
    pinned: !!pinned || severity === 'critical', createdBy: actor
  });

  // Optionally cancel the audience's classes in a window
  let cancelled = 0;
  if (cancelWindow && cancelWindow.date && cancelWindow.from && cancelWindow.to) {
    const from = T.parseHHMM(cancelWindow.from);
    const to = T.parseHHMM(cancelWindow.to);
    if (!from || !to) throw new BroadcastError(400, 'Cancel window needs HH:MM times');
    const winStart = T.atLocal(cancelWindow.date, from.hour, from.minute).getTime();
    const winEnd = T.atLocal(cancelWindow.date, to.hour, to.minute).getTime();
    const occs = await occurrences.getOccurrences({ from: cancelWindow.date, to: cancelWindow.date, sections: a.sections || null, includeTeachers: false });
    const touched = new Set();
    for (const occ of occs) {
      if (occ.kind !== 'regular' || occurrences.OFF_STATUSES.has(occ.status)) continue;
      const s = new Date(occ.startsAt).getTime();
      if (s < winStart || s >= winEnd) continue;
      await ClassOverride().updateMany({ slotKey: occ.slotKey, date: occ.date, status: 'active' }, { $set: { status: 'superseded' } });
      await ClassOverride().create({
        type: 'cancelled', status: 'active', slotKey: occ.slotKey, date: occ.date, scheme: occ.scheme, section: occ.section,
        courseCode: occ.courseCode, courseName: occ.courseName,
        original: { startsAt: new Date(occ.startsAt), endsAt: new Date(occ.endsAt), room: occ.room },
        reason: t, createdBy: actor
      });
      cancelled++;
      touched.add(occ.section);
    }
    ann.cancelWindow = cancelWindow;
    ann.cancelledCount = cancelled;
    for (const s of touched) realtime.toSection(s, 'occurrence:changed', { section: s, date: cancelWindow.date, type: 'cancelled', announcementId: String(ann._id) });
  }

  const recipients = [...a.students, ...a.teachers];
  const result = await alerts.dispatch({
    recipients, type: 'broadcast', severity, dedupeKey: `broadcast:${ann._id}`,
    render: () => ({ title: t, body: ann.body + (cancelled ? `${ann.body ? ' ' : ''}(${cancelled} classes cancelled)` : '') }),
    data: { announcementId: String(ann._id), audience: ann.audience, cancelled }
  });
  ann.recipientCount = recipients.length;
  await ann.save();

  const view = announcementView(ann.toObject());
  realtime.toAll('broadcast:new', view);
  realtime.toRole('admin', 'activity', { id: `b_${ann._id}`, kind: 'broadcast', title: t, severity, audience: recipients.length, cancelled, by: { name: actor.name, role: actor.role }, at: new Date(clock.now()).toISOString() });
  return { announcement: view, notified: result.created, recipientCount: recipients.length, cancelled };
}

function announcementView(a) {
  return {
    id: String(a._id), title: a.title, body: a.body, severity: a.severity, category: a.category || 'general', audience: a.audience,
    pinned: !!a.pinned, recipientCount: a.recipientCount, cancelledCount: a.cancelledCount || 0,
    by: a.createdBy ? { name: a.createdBy.name, role: a.createdBy.role } : null, createdAt: a.createdAt
  };
}

/** Announcements visible to a user (admins see all) */
async function listFor(user, limit = 20) {
  const list = await Announcement().find({}).sort({ createdAt: -1 }).limit(100).lean();
  if (user.role === 'admin') return list.slice(0, limit).map(announcementView);
  const id = String(user.id || user._id);
  const mySections = new Set(dir.sectionsOf(id));
  const myCourses = new Set([...dir.pairsOf(id)].map(p => p.split('|')[0]));
  const out = list.filter(a => {
    const au = a.audience || {};
    switch (au.type) {
      case 'all': return true;
      case 'teachers': return user.role === 'teacher';
      case 'scheme': return [...mySections].some(s => dir.schemeOf(s) === au.scheme);
      case 'sections': return (au.sections || []).some(s => mySections.has(s));
      case 'course': return myCourses.has(au.courseCode);
      default: return false;
    }
  });
  return out.slice(0, limit).map(announcementView);
}

module.exports = { BroadcastError, resolveAudience, previewCount, send, listFor, announcementView };

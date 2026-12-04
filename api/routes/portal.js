/**
 * Portal API (mounted at /api):
 *   /me, /me/dashboard, /me/notifications            the signed-in user
 *   /occurrences ...                                  effective classes + change actions
 *   /extra-classes, /class-overrides, /changes        extra classes, undo, change log
 *   /broadcasts, /admin/broadcasts                    announcements
 *   /admin/dashboard, /admin/directory, /search       admin views
 */
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const { authenticateToken, requireRole } = require('../../middleware/auth');
const { Notification, ClassOverride, Announcement, UploadBatch } = require('../../models/portal');
const dir = require('../../services/directory');
const occurrences = require('../../services/occurrenceService');
const changes = require('../../services/changeService');
const alerts = require('../../services/alertService');
const broadcasts = require('../../services/broadcastService');
const realtime = require('../../services/realtime');
const reminders = require('../../services/reminderEngine');
const clock = require('../../services/clock');
const T = require('../../services/time');
const N = require('../../services/normalize');

function handle(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error(e);
      res.status(status).json({ success: false, message: e.message || 'Something went wrong', ...(e.extra || {}) });
    }
  };
}

const ok = (res, data, extra) => res.json({ success: true, data, ...(extra || {}) });
const uid = req => String(req.user.id || req.user._id);
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

function today() { return T.dateKeyOf(clock.now()); }

/** Pairs a non-admin user may see; admins see everything (null) */
function scopeFor(req) {
  return req.user.role === 'admin' ? null : dir.pairsOf(uid(req));
}

function personView(p) {
  if (!p) return null;
  return { id: p.id, name: p.name, email: p.email, role: p.role, studentId: p.studentId || null, scheme: p.scheme || null, homeSection: p.homeSection || null, designation: p.designation || null, department: p.department || null };
}

router.use(authenticateToken);

// ---------------------------------------------------------------------------
// Me
// ---------------------------------------------------------------------------
router.get('/me', handle(async (req, res) => {
  const id = uid(req);
  const p = dir.person(id) || { id, name: req.user.name, email: req.user.email, role: req.user.role };
  const pairs = [...dir.pairsOf(id)].map(k => {
    const [courseCode, section] = k.split('|');
    const row = dir.rows.find(r => r.courseCode === courseCode && r.section === section);
    return { courseCode, section, courseName: row ? row.courseName : courseCode, scheme: dir.schemeOf(section) };
  }).sort((a, b) => a.section.localeCompare(b.section, 'en', { numeric: true }) || a.courseCode.localeCompare(b.courseCode));
  ok(res, { user: { ...personView(p), role: req.user.role, username: req.user.username || null }, courses: pairs, sections: dir.sectionsOf(id), clock: clock.snapshot() });
}));

async function unreadCount(id) {
  return Notification().countDocuments({ recipient: new mongoose.Types.ObjectId(id), readAt: null });
}

async function nextClassFor(pairs) {
  const from = today();
  const occs = await occurrences.getOccurrences({ from, to: T.addDays(from, 7), pairs });
  return occs.find(o => o.phase === 'live') || occs.find(o => o.phase === 'upcoming') || null;
}

async function userDashboard(req) {
  const id = uid(req);
  const pairs = dir.pairsOf(id);
  const d = today();
  const weekFrom = T.weekStart(d);
  const weekTo = T.addDays(weekFrom, 4);
  const [todayOccs, weekOccs, next, notifs, unread, anns] = await Promise.all([
    occurrences.getOccurrences({ from: d, to: d, pairs }),
    occurrences.getOccurrences({ from: weekFrom, to: weekTo, pairs, includeTeachers: false }),
    nextClassFor(pairs),
    Notification().find({ recipient: new mongoose.Types.ObjectId(id) }).sort({ createdAt: -1 }).limit(6).lean(),
    unreadCount(id),
    broadcasts.listFor(req.user, 3)
  ]);
  let afterNext = null;
  if (next) {
    const nextList = await occurrences.getOccurrences({ from: next.date, to: next.date, pairs, includeTeachers: false });
    afterNext = nextList.find(o => o.startsAt > next.startsAt && !occurrences.OFF_STATUSES.has(o.status)) || null;
  }
  const changesThisWeek = weekOccs.filter(o => o.status !== 'scheduled').length;
  const tomorrow = await occurrences.getOccurrences({ from: T.addDays(d, 1), to: T.addDays(d, 3), pairs, includeTeachers: false });
  const firstTomorrow = tomorrow.find(o => !occurrences.OFF_STATUSES.has(o.status)) || null;

  const data = {
    today: todayOccs,
    nextClass: next,
    afterNext,
    firstUpcomingDay: firstTomorrow,
    stats: {
      classesToday: todayOccs.filter(o => !occurrences.OFF_STATUSES.has(o.status)).length,
      remainingToday: todayOccs.filter(o => o.phase === 'upcoming' || o.phase === 'live').length,
      classesThisWeek: weekOccs.filter(o => !occurrences.OFF_STATUSES.has(o.status)).length,
      changesThisWeek
    },
    notifications: notifs.map(alerts.notificationView),
    unreadCount: unread,
    announcements: anns
  };

  if (req.user.role === 'teacher') {
    const mine = await ClassOverride().find({ 'createdBy.id': new mongoose.Types.ObjectId(id) }).sort({ createdAt: -1 }).limit(6).lean();
    data.recentChanges = await Promise.all(mine.map(async o => ({ ...changeView(o), receipts: await alerts.receipts(o._id) })));
    const sections = dir.sectionsOf(id);
    data.sectionsTaught = sections;
    data.studentsReached = new Set([...pairs].flatMap(p => { const [c, s] = p.split('|'); return dir.studentsFor(c, s); })).size;
  }
  return data;
}

function changeView(o) {
  return {
    id: String(o._id), type: o.type, status: o.status, courseCode: o.courseCode, courseName: o.courseName, section: o.section,
    scheme: o.scheme, date: o.date, original: o.original, next: o.next, lateMinutes: o.lateMinutes, reason: o.reason,
    by: o.createdBy ? { name: o.createdBy.name, role: o.createdBy.role } : null, createdAt: o.createdAt
  };
}

router.get('/me/dashboard', handle(async (req, res) => {
  if (req.user.role === 'admin') return ok(res, await adminDashboard());
  ok(res, await userDashboard(req));
}));

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
router.get('/me/notifications', handle(async (req, res) => {
  const id = new mongoose.Types.ObjectId(uid(req));
  const limit = Math.min(100, Number(req.query.limit) || 30);
  const q = { recipient: id };
  if (req.query.unread === '1') q.readAt = null;
  if (req.query.type === 'changes') q.type = { $in: ['cancelled', 'rescheduled', 'room_changed', 'late', 'extra_class', 'restored', 'timetable_updated'] };
  else if (req.query.type === 'reminders') q.type = 'reminder';
  else if (req.query.type === 'announcements') q.type = 'broadcast';
  if (req.query.before) q.createdAt = { $lt: new Date(req.query.before) };
  const items = await Notification().find(q).sort({ createdAt: -1 }).limit(limit).lean();
  ok(res, { items: items.map(alerts.notificationView), unreadCount: await unreadCount(uid(req)) });
}));

async function afterRead(userId, docs) {
  realtime.toUser(userId, 'notification:read', { ids: docs.map(d => String(d._id)) });
  const overrideIds = [...new Set(docs.map(d => d.data && d.data.overrideId).filter(Boolean))];
  for (const oid of overrideIds) {
    const o = await ClassOverride().findById(oid, { createdBy: 1 }).lean();
    const r = await alerts.receipts(oid);
    const payload = { overrideId: oid, ...r };
    if (o && o.createdBy && o.createdBy.id) realtime.toUser(String(o.createdBy.id), 'receipts:update', payload);
    realtime.toRole('admin', 'receipts:update', payload);
  }
}

router.post('/me/notifications/read-all', handle(async (req, res) => {
  const id = new mongoose.Types.ObjectId(uid(req));
  const docs = await Notification().find({ recipient: id, readAt: null }, { data: 1 }).lean();
  await Notification().updateMany({ recipient: id, readAt: null }, { $set: { readAt: new Date(clock.now()) } });
  await afterRead(uid(req), docs);
  ok(res, { updated: docs.length, unreadCount: 0 });
}));

router.post('/me/notifications/:id/:action(read|ack)', handle(async (req, res) => {
  if (!/^[a-f0-9]{24}$/.test(req.params.id)) return res.status(404).json({ success: false, message: 'Not found' });
  const set = { readAt: new Date(clock.now()) };
  if (req.params.action === 'ack') set.ackAt = new Date(clock.now());
  const doc = await Notification().findOneAndUpdate({ _id: req.params.id, recipient: new mongoose.Types.ObjectId(uid(req)) }, { $set: set }, { new: true }).lean();
  if (!doc) return res.status(404).json({ success: false, message: 'Not found' });
  await afterRead(uid(req), [doc]);
  ok(res, { notification: alerts.notificationView(doc), unreadCount: await unreadCount(uid(req)) });
}));

// ---------------------------------------------------------------------------
// Occurrences (effective classes) and changes
// ---------------------------------------------------------------------------
router.get('/occurrences', handle(async (req, res) => {
  const from = isDate(req.query.from) ? req.query.from : today();
  const to = isDate(req.query.to) ? req.query.to : from;
  if (to < from || T.dateRange(from, to).length > 31) return res.status(400).json({ success: false, message: 'Use a date range of up to 31 days' });
  const q = { from, to, pairs: scopeFor(req) };
  if (req.query.section) q.sections = new Set(String(req.query.section).toUpperCase().split(','));
  if (req.query.room) q.room = String(req.query.room).toUpperCase();
  if (req.query.teacherId && req.user.role === 'admin') q.pairs = dir.pairsOf(req.query.teacherId);
  if (req.user.role === 'admin' && !q.sections && !q.room && !req.query.teacherId && T.dateRange(from, to).length > 7) {
    return res.status(400).json({ success: false, message: 'Filter by section, room or teacher for ranges over a week' });
  }
  ok(res, await occurrences.getOccurrences(q), { clock: clock.snapshot() });
}));

async function visibleOccurrence(req) {
  const occ = await occurrences.getById(req.params.id);
  if (!occ) { const e = new Error('Class not found'); e.status = 404; throw e; }
  const scope = scopeFor(req);
  if (scope && !scope.has(dir.pairKey(occ.courseCode, occ.section))) { const e = new Error('Not your class'); e.status = 403; throw e; }
  return occ;
}

router.get('/occurrences/:id', handle(async (req, res) => {
  const occ = await visibleOccurrence(req);
  const history = occ.slotKey
    ? await ClassOverride().find({ slotKey: occ.slotKey, date: occ.date }).sort({ createdAt: -1 }).lean()
    : (occ._override ? [occ._override] : []);
  const current = occ._override;
  delete occ._override;
  const audience = alerts.classAudience(occ.courseCode, occ.section);
  ok(res, {
    occurrence: occ,
    history: history.map(changeView),
    audience: { students: audience.students.length, teachers: audience.teachers.length },
    receipts: current ? await alerts.receipts(current._id) : null,
    canEdit: changes.canEdit(req.user, occ.courseCode, occ.section)
  });
}));

router.get('/occurrences/:id/free-rooms', handle(async (req, res) => {
  const occ = await visibleOccurrence(req);
  ok(res, await occurrences.freeRooms(occ.date, new Date(occ.startsAt).getTime(), new Date(occ.endsAt).getTime(), occ.id));
}));

router.get('/occurrences/:id/free-slots', handle(async (req, res) => {
  const occ = await visibleOccurrence(req);
  const duration = Math.round((new Date(occ.endsAt) - new Date(occ.startsAt)) / 60000) || 60;
  ok(res, await occurrences.freeSlots({ section: occ.section, courseCode: occ.courseCode, fromDate: today(), days: 7, excludeId: occ.id, durationMinutes: duration }));
}));

const actions = {
  cancel: (id, user, b) => changes.cancel(id, user, b),
  room: (id, user, b) => changes.changeRoom(id, user, b),
  late: (id, user, b) => changes.runningLate(id, user, b),
  reschedule: (id, user, b) => changes.reschedule(id, user, b)
};

router.post('/occurrences/:id/:action(cancel|room|late|reschedule)', requireRole('teacher', 'admin'), handle(async (req, res) => {
  const result = await actions[req.params.action](req.params.id, req.user, req.body || {});
  ok(res, result);
}));

router.get('/extra-classes/free-slots', requireRole('teacher', 'admin'), handle(async (req, res) => {
  const section = String(req.query.section || '').toUpperCase();
  const courseCode = String(req.query.courseCode || '').toUpperCase();
  if (!changes.canEdit(req.user, courseCode, section)) return res.status(403).json({ success: false, message: 'Not your class' });
  ok(res, await occurrences.freeSlots({ section, courseCode, fromDate: today(), days: 7 }));
}));

router.post('/extra-classes', requireRole('teacher', 'admin'), handle(async (req, res) => {
  ok(res, await changes.extraClass(req.user, req.body || {}));
}));

router.delete('/class-overrides/:id', requireRole('teacher', 'admin'), handle(async (req, res) => {
  ok(res, await changes.revert(req.params.id, req.user));
}));

router.get('/changes', handle(async (req, res) => {
  const q = {};
  if (req.user.role === 'teacher' && req.query.scope !== 'classes') q['createdBy.id'] = new mongoose.Types.ObjectId(uid(req));
  else if (req.user.role !== 'admin') {
    const pairs = [...dir.pairsOf(uid(req))].map(p => { const [c, s] = p.split('|'); return { courseCode: c, section: s }; });
    if (!pairs.length) return ok(res, []);
    q.$or = pairs;
  }
  if (req.query.status) q.status = req.query.status;
  const list = await ClassOverride().find(q).sort({ createdAt: -1 }).limit(Math.min(200, Number(req.query.limit) || 50)).lean();
  const withReceipts = req.query.receipts === '1';
  ok(res, await Promise.all(list.map(async o => ({ ...changeView(o), receipts: withReceipts ? await alerts.receipts(o._id) : undefined }))));
}));

// ---------------------------------------------------------------------------
// Broadcasts
// ---------------------------------------------------------------------------
router.get('/broadcasts', handle(async (req, res) => {
  ok(res, await broadcasts.listFor(req.user, Math.min(50, Number(req.query.limit) || 20)));
}));

router.post('/admin/broadcasts/preview', requireRole('admin'), handle(async (req, res) => {
  ok(res, broadcasts.previewCount((req.body || {}).audience || { type: 'all' }));
}));

router.post('/admin/broadcasts', requireRole('admin'), handle(async (req, res) => {
  ok(res, await broadcasts.send(req.user, req.body || {}));
}));

// ---------------------------------------------------------------------------
// Admin dashboard, directory, search
// ---------------------------------------------------------------------------
async function adminDashboard() {
  const d = today();
  const nowMs = clock.now();
  const weekFrom = T.weekStart(d);
  const [todayOccs, weekOccs] = await Promise.all([
    occurrences.getOccurrences({ from: d, to: d, includeTeachers: false }),
    occurrences.getOccurrences({ from: weekFrom, to: T.addDays(weekFrom, 4), includeTeachers: false })
  ]);
  const active = todayOccs.filter(o => !occurrences.OFF_STATUSES.has(o.status));
  const liveNow = active.filter(o => o.phase === 'live');
  const roomsInUse = new Set(liveNow.map(o => o.room).filter(Boolean));
  const statusCounts = { scheduled: 0, cancelled: 0, rescheduled: 0, room_changed: 0, late: 0, extra: 0, moved_away: 0 };
  for (const o of todayOccs) statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;

  const byDay = [1, 2, 3, 4, 5].map(day => {
    const date = T.addDays(weekFrom, day - 1);
    const list = weekOccs.filter(o => o.date === date);
    return {
      day, date, label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][day - 1],
      classes: list.filter(o => !occurrences.OFF_STATUSES.has(o.status)).length,
      changes: list.filter(o => o.status !== 'scheduled').length
    };
  });

  const since = new Date(nowMs - 24 * 3600 * 1000);
  const notifAgg = await Notification().aggregate([
    { $match: { createdAt: { $gte: new Date(Math.min(since.getTime(), Date.now() - 24 * 3600 * 1000)) } } },
    { $group: { _id: '$type', n: { $sum: 1 }, read: { $sum: { $cond: [{ $ne: ['$readAt', null] }, 1, 0] } } } }
  ]);
  const delivered = notifAgg.reduce((a, x) => a + x.n, 0);
  const seen = notifAgg.reduce((a, x) => a + x.read, 0);

  const [recentChanges, recentBroadcasts, lastUploads] = await Promise.all([
    ClassOverride().find({}).sort({ createdAt: -1 }).limit(12).lean(),
    Announcement().find({}).sort({ createdAt: -1 }).limit(5).lean(),
    UploadBatch().find({ status: 'published' }).sort({ publishedAt: -1 }).limit(4).lean()
  ]);

  const activity = [
    ...recentChanges.map(o => ({
      id: String(o._id), kind: 'change', type: o.status === 'reverted' ? 'restored' : o.type, courseCode: o.courseCode, section: o.section,
      room: o.original && o.original.room, newRoom: o.next && o.next.room, startsAt: o.original && o.original.startsAt,
      newStartsAt: o.next && o.next.startsAt, lateMinutes: o.lateMinutes, reason: o.reason,
      by: o.createdBy ? { name: o.createdBy.name, role: o.createdBy.role } : null, at: o.createdAt
    })),
    ...recentBroadcasts.map(a => ({ id: `b_${a._id}`, kind: 'broadcast', title: a.title, severity: a.severity, audience: a.recipientCount, cancelled: a.cancelledCount, by: a.createdBy ? { name: a.createdBy.name, role: a.createdBy.role } : null, at: a.createdAt }))
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 15);

  // Data health: core section+course pairs with no teacher
  const unassigned = [];
  const seenPairs = new Set();
  for (const r of dir.rows) {
    const k = dir.pairKey(r.courseCode, r.section);
    if (seenPairs.has(k)) continue;
    seenPairs.add(k);
    if (!dir.teachersFor(r.courseCode, r.section).length) unassigned.push({ courseCode: r.courseCode, section: r.section });
  }
  const tbaRooms = dir.rows.filter(r => !r.room).length;

  const upcoming = active.filter(o => o.phase === 'upcoming').slice(0, 8);
  return {
    counts: dir.stats(),
    today: {
      date: d,
      classes: active.length,
      liveNow: liveNow.length,
      completed: active.filter(o => o.phase === 'completed').length,
      upcoming: active.filter(o => o.phase === 'upcoming').length,
      roomsInUse: roomsInUse.size,
      roomsTotal: dir.rooms.filter(r => !N.isSharedRoom(r)).length,
      changes: todayOccs.filter(o => o.status !== 'scheduled').length,
      statusCounts
    },
    liveClasses: liveNow.slice(0, 40),
    upcomingClasses: upcoming,
    byDay,
    notifications: { delivered, seen, byType: Object.fromEntries(notifAgg.map(x => [x._id, x.n])) },
    presence: realtime.presence(),
    activity,
    health: { unassignedCount: unassigned.length, unassigned: unassigned.slice(0, 12), tbaRooms, quarantined: await mongoose.connection.db.collection('timetable_quarantine').countDocuments() },
    versions: lastUploads.map(u => ({ id: String(u._id), scheme: u.scheme, filename: u.filename, publishedAt: u.publishedAt, by: u.publishedBy && u.publishedBy.name, stats: u.stats })),
    engine: reminders.status()
  };
}

router.get('/admin/dashboard', requireRole('admin'), handle(async (req, res) => ok(res, await adminDashboard())));

router.get('/admin/directory', requireRole('admin'), handle(async (req, res) => {
  const sections = dir.sections.map(s => ({
    section: s, scheme: dir.schemeOf(s), core: N.isCoreSection(s),
    students: dir.homeSectionStudents(s).length || new Set(dir.rows.filter(r => r.section === s).flatMap(r => dir.studentsFor(r.courseCode, s))).size,
    courses: [...new Set(dir.rows.filter(r => r.section === s).map(r => r.courseCode))]
  }));
  const teachers = [...dir.people.values()].filter(p => p.role === 'teacher').map(t => ({
    ...personView(t), courses: [...dir.pairsOf(t.id)].map(k => { const [c, s] = k.split('|'); return { courseCode: c, section: s }; })
  })).sort((a, b) => a.name.localeCompare(b.name));
  const courses = [...new Set(dir.rows.map(r => r.courseCode))].sort().map(c => ({ courseCode: c, courseName: (dir.rows.find(r => r.courseCode === c) || {}).courseName || c }));
  ok(res, { sections, teachers, rooms: dir.rooms, courses });
}));

router.get('/search', handle(async (req, res) => {
  const q = String(req.query.q || '').trim().toUpperCase();
  if (q.length < 1) return ok(res, { courses: [], rooms: [], sections: [], teachers: [] });
  const scope = scopeFor(req);
  const allowedRows = scope ? dir.rows.filter(r => scope.has(dir.pairKey(r.courseCode, r.section))) : dir.rows;
  const courses = [...new Map(allowedRows.filter(r => r.courseCode.includes(q) || String(r.courseName || '').toUpperCase().includes(q)).map(r => [r.courseCode, { courseCode: r.courseCode, courseName: r.courseName }])).values()].slice(0, 6);
  const rooms = dir.rooms.filter(r => r.includes(q)).slice(0, 6);
  const sections = (scope ? dir.sectionsOf(uid(req)) : dir.sections).filter(s => s.includes(q)).slice(0, 6);
  const teachers = req.user.role === 'student' ? [] : [...dir.people.values()].filter(p => p.role === 'teacher' && p.name.toUpperCase().includes(q)).slice(0, 6).map(personView);
  ok(res, { courses, rooms, sections, teachers });
}));


/* ---------------- Timetable uploads (admin) ---------------- */
const multer = require('multer');
const uploads = require('../../services/uploadService');
const xlsxUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, /\.xlsx$/i.test(file.originalname))
});
const uploadErr = fn => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof uploads.UploadError) return res.status(e.status).json({ success: false, message: e.message });
    console.error('Upload error:', e);
    res.status(500).json({ success: false, message: 'Upload failed' });
  }
};
router.get('/admin/uploads', requireRole('admin'), uploadErr(async (req, res) => ok(res, await uploads.list())));
router.post('/admin/uploads', requireRole('admin'), xlsxUpload.single('file'), uploadErr(async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'Attach an .xlsx file' });
  ok(res, await uploads.createBatch(req.user, { buffer: req.file.buffer, filename: req.file.originalname, scheme: req.body.scheme }));
}));
router.get('/admin/uploads/:id', requireRole('admin'), uploadErr(async (req, res) => ok(res, await uploads.getBatch(req.params.id))));
router.post('/admin/uploads/:id/fix', requireRole('admin'), uploadErr(async (req, res) => {
  const ids = req.body && req.body.ids === 'all' ? 'all' : (Array.isArray(req.body && req.body.ids) ? req.body.ids.map(String) : []);
  ok(res, await uploads.applyFixes(req.params.id, ids));
}));
router.post('/admin/uploads/:id/publish', requireRole('admin'), uploadErr(async (req, res) => ok(res, await uploads.publish(req.params.id, req.user))));
router.delete('/admin/uploads/:id', requireRole('admin'), uploadErr(async (req, res) => ok(res, await uploads.discard(req.params.id))));
router.get('/admin/timetable/export', requireRole('admin'), uploadErr(async (req, res) => {
  const scheme = String(req.query.scheme || '').toUpperCase();
  const demo = req.query.demo === '1' && require('./demo').DEMO;
  const buf = demo ? await uploads.demoFile(scheme) : await uploads.exportScheme(scheme);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Scheme-${scheme === 'A' ? 'A' : 'B'}-${demo ? 'revised' : 'current'}.xlsx"`);
  res.send(Buffer.from(buf));
}));

module.exports = router;

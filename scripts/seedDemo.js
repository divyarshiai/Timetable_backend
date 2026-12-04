/**
 * Seed realistic demo data on top of the cleaned timetable.
 *
 *   node scripts/seedDemo.js            # seed (idempotent: removes previous demo data first)
 *   node scripts/seedDemo.js --reset    # also restore the clean timetable snapshot and wipe
 *                                       # all class changes / notifications / broadcasts / uploads
 *
 * Creates (all synthetic, emails @demo.kiit.local which cannot receive mail):
 *   - ~12 students per core section, enrolled in their section's courses + one elective
 *   - teachers for every core course, 2–4 sections each with no clashes
 *   - section assignments for the existing elective faculty
 *   - personas for one-click login, with random passwords in .demo-credentials.json
 *   - a little history (past changes, notifications, announcements)
 * Refuses to run in production or against a non-local database.
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { connectDatabase, disconnectDatabase } = require('../config/database');
const { getStudentModel } = require('../models/Student');
const { getUserModel } = require('../models/User');
const { getEnrollmentModel } = require('../models/Enrollment');
const { getTeacherAssignmentModel } = require('../models/TeacherAssignment');
const { getTimetableModel } = require('../models/Timetable');
const { ClassOverride, Notification, Announcement, UploadBatch, AppState } = require('../models/portal');
const dir = require('../services/directory');
const alerts = require('../services/alertService');
const occurrences = require('../services/occurrenceService');
const clock = require('../services/clock');
const T = require('../services/time');
const N = require('../services/normalize');

const RESET = process.argv.includes('--reset');
const PER_SECTION = Number(process.env.SEED_STUDENTS_PER_SECTION) || 60;
const TAG = 'demo';
const DOMAIN = 'demo.kiit.local';

if (process.env.NODE_ENV === 'production') { console.error('Refusing to seed in production.'); process.exit(1); }
const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/timetable-system';
if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)/.test(uri)) { console.error('Refusing to seed a non-local database.'); process.exit(1); }

// Deterministic random numbers so every seed produces the same people
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rand = mulberry32(20260204);
const pick = arr => arr[Math.floor(rand() * arr.length)];

const FIRST = ['Aarav', 'Ananya', 'Ishaan', 'Diya', 'Arjun', 'Sneha', 'Rohan', 'Priyanka', 'Aditya', 'Sanya', 'Kabir', 'Riya', 'Vivaan', 'Tanvi', 'Shaurya', 'Ishita', 'Ayaan', 'Meera', 'Reyansh', 'Nandini', 'Atharv', 'Pooja', 'Krish', 'Sakshi', 'Dhruv', 'Anushka', 'Aryan', 'Simran', 'Siddharth', 'Kavya', 'Om', 'Lipsa', 'Subham', 'Smruti', 'Debasish', 'Swagatika', 'Biswajit', 'Sasmita', 'Satyajit', 'Pragyan', 'Soumya', 'Ankita', 'Rudra', 'Jyotirmayee', 'Abhisek', 'Barsha', 'Sambit', 'Itishree', 'Tushar', 'Monalisa'];
const LAST = ['Mohanty', 'Mishra', 'Panda', 'Nayak', 'Das', 'Sahoo', 'Pradhan', 'Patnaik', 'Behera', 'Rout', 'Jena', 'Swain', 'Dash', 'Mohapatra', 'Tripathy', 'Samal', 'Biswal', 'Parida', 'Senapati', 'Sharma', 'Singh', 'Gupta', 'Reddy', 'Iyer', 'Kumar', 'Verma', 'Banerjee', 'Ghosh', 'Sen', 'Agarwal'];
const FACULTY_FIRST = ['Rakesh', 'Ananya', 'Subhashree', 'Prakash', 'Madhusmita', 'Sanjay', 'Lopamudra', 'Debabrata', 'Sangita', 'Manas', 'Rashmi', 'Bibhuti', 'Sujata', 'Ashok', 'Nibedita', 'Pradeep', 'Suchismita', 'Ramesh', 'Archana', 'Tapas', 'Mamata', 'Saroj', 'Sarita', 'Bijay', 'Gitanjali', 'Sudhir', 'Banita', 'Chinmay', 'Jayashree', 'Kailash'];

const DEPARTMENT = {
  'T&NM': 'Mathematics', PHY: 'Physics', 'PHY LAB': 'Physics', CHEM: 'Chemistry', 'CHEM LAB': 'Chemistry',
  EVS: 'Environmental Science', SCLS: 'Life Sciences', ENG: 'Humanities', 'COMM LAB': 'Humanities',
  'PL(T) & PROGRAMMING LAB': 'Computer Science', 'ED & GRAPHICS': 'Mechanical Engineering', 'E MECH': 'Mechanical Engineering',
  'E MECH LAB': 'Mechanical Engineering', WORKSHOP: 'Mechanical Engineering', BEE: 'Electrical Engineering',
  BETC: 'Electronics Engineering', 'ENGG LAB': 'Engineering', SY: 'Sustainability'
};
const DESIGNATIONS = ['Assistant Professor', 'Assistant Professor', 'Associate Professor', 'Professor'];

function minutes(t) { return t.hour * 60 + t.minute; }
function interval(r) { return [r.day, minutes(r.time.start), minutes(r.time.end || { hour: r.time.start.hour + 1, minute: r.time.start.minute })]; }
function clashes(list, iv) { return list.some(x => x[0] === iv[0] && x[1] < iv[2] && iv[1] < x[2]); }

const usedEmails = new Set();
function emailFor(first, last, suffix) {
  let base = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '');
  let e = `${base}${suffix || ''}@${DOMAIN}`;
  let i = 2;
  while (usedEmails.has(e)) e = `${base}${i++}@${DOMAIN}`;
  usedEmails.add(e);
  return e;
}

(async () => {
  const t0 = Date.now();
  await connectDatabase();
  const db = mongoose.connection.db;
  const Student = getStudentModel();
  const User = getUserModel();
  const Enrollment = getEnrollmentModel();
  const Assignment = getTeacherAssignmentModel();
  const Timetable = getTimetableModel();

  // ---- Clean timetable snapshot (taken once, restored on --reset) ----
  const snapCol = db.collection('timetable_clean_snapshot');
  if (await snapCol.countDocuments() === 0) {
    const rows = await db.collection('timetables').find({}).toArray();
    if (rows.length) await snapCol.insertMany(rows);
    console.log(`Saved clean timetable snapshot (${rows.length} rows)`);
  }
  if (RESET) {
    const snap = await snapCol.find({}).toArray();
    await db.collection('timetables').deleteMany({});
    await db.collection('timetables').insertMany(snap);
    await Promise.all([ClassOverride().deleteMany({}), Notification().deleteMany({}), Announcement().deleteMany({}), UploadBatch().deleteMany({})]);
    console.log(`Reset: timetable restored (${snap.length} rows); changes, notifications, broadcasts and uploads cleared`);
  }

  // ---- Remove previous demo data ----
  const oldDemo = await Student.find({ $or: [{ seedTag: TAG }, { email: /@demo\.kiit\.local$/ }, { email: /^demo\.student\d*@example\.com$/ }] }, { _id: 1 }).lean();
  const oldIds = oldDemo.map(d => d._id);
  await Promise.all([
    Enrollment.deleteMany({ $or: [{ seedTag: TAG }, { student: { $in: oldIds } }] }),
    Assignment.deleteMany({ $or: [{ seedTag: TAG }, { teacher: { $in: oldIds } }] }),
    Notification().deleteMany({ $or: [{ seedTag: TAG }, { recipient: { $in: oldIds } }] }),
    ClassOverride().deleteMany({ seedTag: TAG }),
    Announcement().deleteMany({ seedTag: TAG })
  ]);
  await Student.deleteMany({ _id: { $in: oldIds } });
  await User.deleteMany({ username: { $in: ['demo.admin', 'timetable.office'] } });
  console.log(`Removed previous demo people: ${oldIds.length}`);

  const rows = await Timetable.find({ day: { $gte: 1, $lte: 5 } }).lean();
  const coreRows = rows.filter(r => N.isCoreSection(r.section));
  const electiveRows = rows.filter(r => !N.isCoreSection(r.section));
  const sections = [...new Set(coreRows.map(r => r.section))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

  // ---- Elective faculty already in the DB: give their assignments a section ----
  const electiveSections = new Set(electiveRows.map(r => r.section));
  const legacy = await Assignment.find({ section: null }).lean();
  let patched = 0;
  for (const a of legacy) {
    if (electiveSections.has(a.courseCode)) {
      await Assignment.updateOne({ _id: a._id }, { $set: { section: a.courseCode } });
      patched++;
    }
  }
  console.log(`Elective assignments given a section: ${patched}/${legacy.length}`);
  const coveredElective = new Set((await Assignment.find({ section: { $ne: null } }).lean()).map(a => `${a.courseCode}|${a.section}`));

  // ---- Teachers for core courses (greedy, no clashes, 2–4 sections each) ----
  const byCourse = new Map();
  for (const r of coreRows) {
    if (!byCourse.has(r.courseCode)) byCourse.set(r.courseCode, new Map());
    const m = byCourse.get(r.courseCode);
    if (!m.has(r.section)) m.set(r.section, []);
    m.get(r.section).push(r);
  }
  // Leave two pairs without a teacher so the admin "data health" card has something real to show
  const LEAVE_UNASSIGNED = new Set(['SY|A29', 'WORKSHOP|A30']);
  const teachers = []; // { first, last, title, courses: Set, sections: [{course, section}], intervals: [] }
  let facultyIdx = 0;
  for (const [course, secMap] of [...byCourse.entries()].sort()) {
    const pool = [];
    const order = [...secMap.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    // Persona: the B16 T&NM teacher should be found first and teach a few sections
    if (course === 'T&NM') order.sort((a, b) => (a === 'B16' ? -1 : b === 'B16' ? 1 : 0));
    for (const sec of order) {
      if (LEAVE_UNASSIGNED.has(`${course}|${sec}`)) continue;
      const ivs = secMap.get(sec).map(interval);
      let t = pool.find(x => x.scheme === sec[0] && x.sections.length < 4 && !ivs.some(iv => clashes(x.intervals, iv)));
      if (!t) {
        const first = FACULTY_FIRST[facultyIdx % FACULTY_FIRST.length];
        const last = LAST[(facultyIdx * 7 + 3) % LAST.length];
        facultyIdx++;
        t = { first, last, title: rand() < 0.75 ? 'Dr.' : 'Prof.', course, scheme: sec[0], sections: [], intervals: [], department: DEPARTMENT[course] || 'Engineering' };
        pool.push(t);
        teachers.push(t);
      }
      t.sections.push(sec);
      t.intervals.push(...ivs);
    }
  }

  // Elective sections with no faculty yet: one teacher per elective family (e.g. CIE-1..5), no clashes
  const electiveSecs = new Map();
  for (const r of electiveRows) {
    if (coveredElective.has(`${r.courseCode}|${r.section}`) || r.courseCode !== r.section) continue;
    if (!electiveSecs.has(r.section)) electiveSecs.set(r.section, []);
    electiveSecs.get(r.section).push(r);
  }
  const electivePools = new Map();
  for (const [sec, secRows] of [...electiveSecs.entries()].sort()) {
    const family = sec.replace(/-?\d+$/, '');
    if (!electivePools.has(family)) electivePools.set(family, []);
    const pool = electivePools.get(family);
    const ivs = secRows.map(interval);
    let t = pool.find(x => x.sections.length < 4 && !ivs.some(iv => clashes(x.intervals, iv)));
    if (!t) {
      const first = FACULTY_FIRST[facultyIdx % FACULTY_FIRST.length];
      const last = LAST[(facultyIdx * 7 + 3) % LAST.length];
      facultyIdx++;
      t = { first, last, title: rand() < 0.75 ? 'Dr.' : 'Prof.', course: sec, scheme: secRows[0].schema, sections: [], intervals: [], department: 'Electives', perSection: true };
      pool.push(t);
      teachers.push(t);
    }
    t.sections.push(sec);
    t.intervals.push(...ivs);
  }

  // Persona teachers: fixed friendly names for the B16 T&NM and B16 EVS teachers
  const tnmTeacher = teachers.find(t => t.course === 'T&NM' && t.sections.includes('B16'));
  if (tnmTeacher) { tnmTeacher.first = 'Rakesh'; tnmTeacher.last = 'Panda'; tnmTeacher.title = 'Dr.'; tnmTeacher.persona = true; tnmTeacher.designation = 'Associate Professor'; }
  const evsTeacher = teachers.find(t => t.course === 'EVS' && t.sections.includes('B16'));
  if (evsTeacher) { evsTeacher.first = 'Subhashree'; evsTeacher.last = 'Mohanty'; evsTeacher.title = 'Dr.'; evsTeacher.persona = true; evsTeacher.designation = 'Assistant Professor'; }

  const teacherDocs = teachers.map(t => ({
    name: `${t.title} ${t.first} ${t.last}`,
    email: emailFor(t.first, t.last),
    role: 'teacher',
    department: t.department,
    designation: t.designation || pick(DESIGNATIONS),
    studentId: `KIIT-F-${String(1000 + teachers.indexOf(t))}`,
    isPersona: !!t.persona,
    isActive: true,
    seedTag: TAG
  }));
  const insertedTeachers = await Student.insertMany(teacherDocs);
  const assignDocs = [];
  insertedTeachers.forEach((doc, i) => {
    for (const sec of teachers[i].sections) {
      assignDocs.push({ teacher: doc._id, courseCode: teachers[i].perSection ? sec : teachers[i].course, schema: teachers[i].scheme || sec[0], section: sec, semester: 'SPRING-2026', isActive: true, seedTag: TAG });
    }
  });
  await Assignment.insertMany(assignDocs);
  console.log(`Teachers: ${insertedTeachers.length} created, ${assignDocs.length} section assignments`);

  // ---- Students ----
  const electiveBySection = new Map();
  for (const r of electiveRows) {
    if (!electiveBySection.has(r.section)) electiveBySection.set(r.section, { scheme: r.schema, rows: [] });
    electiveBySection.get(r.section).rows.push(r);
  }
  const electiveList = [...electiveBySection.entries()].filter(([s]) => coveredElective.has(`${s}|${s}`) || true);

  const studentDocs = [];
  const enrollPlan = []; // [studentIndex, courseCode, section]
  let roll = 0;
  const personaStudents = { B16: { first: 'Aarav', last: 'Mohapatra' }, A1: { first: 'Priya', last: 'Nayak' } };
  for (const sec of sections) {
    const secRows = coreRows.filter(r => r.section === sec);
    const scheme = secRows[0].schema;
    const courses = [...new Set(secRows.map(r => r.courseCode))];
    const coreIvs = secRows.map(interval);
    const electiveOptions = electiveList.filter(([s, v]) => v.scheme === scheme && !v.rows.map(interval).some(iv => clashes(coreIvs, iv)));
    for (let i = 0; i < PER_SECTION; i++) {
      const persona = i === 0 && personaStudents[sec];
      const first = persona ? persona.first : pick(FIRST);
      const last = persona ? persona.last : pick(LAST);
      roll++;
      const studentId = `25${scheme === 'A' ? '05' : '06'}${String(roll).padStart(4, '0')}`;
      const idx = studentDocs.length;
      studentDocs.push({
        name: `${first} ${last}`, email: persona ? emailFor(first, last) : `${studentId}@${DOMAIN}`, role: 'student', studentId,
        scheme, homeSection: sec, department: 'B.Tech (1st year)', isPersona: !!persona, isActive: true, seedTag: TAG
      });
      for (const c of courses) enrollPlan.push([idx, c, sec]);
      // Personas stay elective-free so their day is simple to follow on stage
      if (!persona && electiveOptions.length) {
        const [eSec] = electiveOptions[(roll + i) % electiveOptions.length];
        enrollPlan.push([idx, eSec, eSec]);
      }
    }
  }
  const insertedStudents = await Student.insertMany(studentDocs);
  await Enrollment.insertMany(enrollPlan.map(([i, c, s]) => ({ student: insertedStudents[i]._id, courseCode: c, section: s, semester: 'SPRING-2026', isActive: true, seedTag: TAG })), { ordered: false });
  console.log(`Students: ${insertedStudents.length} in ${sections.length} sections, ${enrollPlan.length} enrollments`);

  // ---- Admin persona + passwords for personas ----
  const creds = { note: 'Local demo accounts. Generated by scripts/seedDemo.js. Do not commit.', accounts: [] };
  const adminPw = crypto.randomBytes(9).toString('base64url');
  const admin = await User.create({ username: 'timetable.office', name: 'Timetable Office', email: `timetable.office@${DOMAIN}`, password: adminPw, role: 'admin', isActive: true });
  creds.accounts.push({ role: 'admin', login: 'timetable.office', password: adminPw, name: admin.name });
  const personaDocs = await Student.find({ isPersona: true, seedTag: TAG });
  for (const p of personaDocs) {
    const pw = crypto.randomBytes(9).toString('base64url');
    p.password = pw;
    await p.save();
    creds.accounts.push({ role: p.role, login: p.email, password: pw, name: p.name, section: p.homeSection || undefined });
  }
  const credPath = path.join(__dirname, '..', '.demo-credentials.json');
  fs.writeFileSync(credPath, JSON.stringify(creds, null, 2) + '\n', { mode: 0o600 });
  console.log(`Personas: ${creds.accounts.length} (passwords in .demo-credentials.json)`);

  // ---- Demo clock: 25 min before Aarav's (B16) T&NM class with Dr. Rakesh Panda ----
  // so on stage the student's next class is the persona teacher's class.
  await clock.load();
  let snap = clock.snapshot();
  if (RESET || snap.mode !== 'virtual') {
    const mins = t => t.hour * 60 + t.minute;
    const b16 = coreRows.filter(r => r.section === 'B16');
    const targets = b16.filter(r => r.courseCode === 'T&NM')
      .map(r => ({ r, gap: Math.min(999, ...b16.filter(x => x.day === r.day && x !== r && mins(x.time.end || { hour: x.time.start.hour + 1, minute: x.time.start.minute }) <= mins(r.time.start)).map(x => mins(r.time.start) - mins(x.time.end || { hour: x.time.start.hour + 1, minute: x.time.start.minute }))) }));
    // Prefer a class with free time before it (nothing live when the demo starts)
    targets.sort((a, b) => (b.gap >= 30) - (a.gap >= 30) || a.r.day - b.r.day);
    let d = T.dateKeyOf(Date.now());
    let at = null;
    if (targets.length) {
      const t = targets[0].r;
      for (let i = 0; i < 7 && !at; i++) {
        const k = T.addDays(d, i);
        if (T.weekdayOf(k) === t.day) at = T.atLocal(k, t.time.start.hour, t.time.start.minute).getTime() - 25 * 60000;
      }
    }
    if (!at) { while (T.weekdayOf(d) > 5) d = T.addDays(d, 1); at = T.atLocal(d, 9, 40).getTime(); }
    snap = await clock.set({ at, speed: 1 });
  }
  const nowMs = clock.now();
  const todayKey = T.dateKeyOf(nowMs);
  console.log(`Demo clock: ${T.fmtDay(nowMs)} ${T.fmtTime(nowMs)} (${snap.mode})`);

  // ---- History: a few past changes, notifications and announcements ----
  await dir.reload();
  const actorFor = doc => ({ id: doc._id, model: 'Student', role: 'teacher', name: doc.name });
  const tnmDoc = personaDocs.find(p => p.role === 'teacher' && p.department === 'Mathematics');
  const evsDoc = personaDocs.find(p => p.role === 'teacher' && p.department === 'Environmental Science');
  const weekFrom = T.weekStart(todayKey);
  const pastOccs = (await occurrences.getOccurrences({ from: T.addDays(weekFrom, -7), to: T.addDays(todayKey, -1), includeTeachers: false }))
    .filter(o => new Date(o.endsAt).getTime() < nowMs)
    .sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt)); // most recent first, so history lands in this week

  async function pastChange(occ, actorDoc, type, extra, hoursBefore, read) {
    if (!occ) return;
    const createdAt = new Date(new Date(occ.startsAt).getTime() - hoursBefore * 3600000);
    const doc = {
      type, status: 'active', slotKey: occ.slotKey, date: occ.date, scheme: occ.scheme, section: occ.section,
      courseCode: occ.courseCode, courseName: occ.courseName,
      original: { startsAt: new Date(occ.startsAt), endsAt: new Date(occ.endsAt), room: occ.room },
      createdBy: actorFor(actorDoc), seedTag: TAG, createdAt, updatedAt: createdAt, ...extra
    };
    const o = await ClassOverride().create(doc);
    await alerts.notifyChange(o.toObject(), occ, { id: String(actorDoc._id), name: actorDoc.name, role: 'teacher' }, { silent: true, createdAt, readAt: read ? new Date(createdAt.getTime() + 600000) : null, seedTag: TAG });
  }
  const mine = (doc, filter) => pastOccs.filter(o => dir.pairsOf(doc._id).has(dir.pairKey(o.courseCode, o.section)) && (!filter || filter(o)));
  if (tnmDoc) {
    const list = mine(tnmDoc);
    await pastChange(list.find(o => o.section !== 'B16'), tnmDoc, 'cancelled', { reason: 'Official duty' }, 20, true);
    const b16 = list.filter(o => o.section === 'B16');
    await pastChange(b16[0], tnmDoc, 'room_changed', { next: { date: b16[0] && b16[0].date, startsAt: b16[0] && new Date(b16[0].startsAt), endsAt: b16[0] && new Date(b16[0].endsAt), room: 'B-305' }, reason: 'Projector not working in the usual room' }, 3, true);
    await pastChange(b16[1], tnmDoc, 'late', { lateMinutes: 10, reason: 'Stuck in traffic' }, 0.3, true);
  }
  if (evsDoc) {
    const list = mine(evsDoc);
    await pastChange(list[0], evsDoc, 'cancelled', { reason: 'Unwell' }, 15, false);
  }

  // Past reminders for the student personas (read), so their alert centre isn't empty
  for (const p of personaDocs.filter(x => x.role === 'student')) {
    const occs = pastOccs.filter(o => dir.pairsOf(p._id).has(dir.pairKey(o.courseCode, o.section)) && o.status === 'scheduled').slice(0, 4);
    for (const o of occs) {
      await alerts.dispatch({
        recipients: [String(p._id)], type: 'reminder', severity: 'info', dedupeKey: `reminder:${o.id}:student`, seedTag: TAG, silent: true,
        createdAt: new Date(new Date(o.startsAt).getTime() - 10 * 60000), readAt: new Date(new Date(o.startsAt).getTime() - 9 * 60000),
        render: () => ({ title: `${o.courseCode} in 10 min · ${o.room ? 'Room ' + o.room : 'Room TBA'}`, body: `${o.courseName} starts at ${T.fmtTime(o.startsAt)}${o.room ? ' in ' + o.room : ''}.` }),
        data: { occurrenceId: o.id, courseCode: o.courseCode, section: o.section, date: o.date, startsAt: o.startsAt, room: o.room, leadMinutes: 10 }
      });
    }
  }

  const annCreated = new Date(nowMs - 26 * 3600000);
  const ann1 = await Announcement().create({
    title: 'Mid-semester exam schedule published', body: 'The Spring 2026 mid-semester schedule is now on the notice board and in the KIIT portal. Classes continue as per timetable until the exam week.',
    severity: 'info', audience: { type: 'all' }, pinned: false, createdBy: { id: admin._id, model: 'User', role: 'admin', name: admin.name }, seedTag: TAG, createdAt: annCreated, updatedAt: annCreated
  });
  const ann2Created = new Date(nowMs - 50 * 3600000);
  const ann2 = await Announcement().create({
    title: 'Scheme B: lab coats mandatory from Monday', body: 'All Scheme B students must carry lab coats for Physics and Chemistry labs from Monday.',
    severity: 'warning', audience: { type: 'scheme', scheme: 'B' }, createdBy: { id: admin._id, model: 'User', role: 'admin', name: admin.name }, seedTag: TAG, createdAt: ann2Created, updatedAt: ann2Created
  });
  for (const [ann, aud, created] of [[ann1, { type: 'all' }, annCreated], [ann2, { type: 'scheme', scheme: 'B' }, ann2Created]]) {
    const resolved = require('../services/broadcastService').resolveAudience(aud);
    const ids = [...resolved.students, ...resolved.teachers].filter(id => dir.person(id) && dir.person(id).isPersona);
    await alerts.dispatch({ recipients: ids, type: 'broadcast', severity: ann.severity, dedupeKey: `broadcast:${ann._id}`, seedTag: TAG, silent: true, createdAt: created, readAt: created, render: () => ({ title: ann.title, body: ann.body }), data: { announcementId: String(ann._id) } });
    ann.recipientCount = resolved.students.size + resolved.teachers.size;
    await ann.save();
  }

  await AppState().updateOne({ key: 'seed' }, { $set: { value: { at: new Date(), students: insertedStudents.length, teachers: insertedTeachers.length } } }, { upsert: true });
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  await disconnectDatabase();
})().catch(async e => { console.error(e); process.exit(1); });

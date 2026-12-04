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

// A hosted demo server (DEMO_PUBLIC=1) holds only demo data, so it may be reseeded
if (process.env.NODE_ENV === 'production' && process.env.DEMO_PUBLIC !== '1') { console.error('Refusing to seed in production.'); process.exit(1); }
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
/** Unique faculty names: the surname shifts every time the first-name list wraps around */
function facultyName(idx) {
  const first = FACULTY_FIRST[idx % FACULTY_FIRST.length];
  const last = LAST[(idx * 7 + 3 + Math.floor(idx / FACULTY_FIRST.length)) % LAST.length];
  return { first, last };
}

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

  // ---- Demo only: give classes with no room in the source sheet their section's usual room ----
  {
    const all = await db.collection('timetables').find({}).toArray();
    const hasRoom = r => r.room && String(r.room).trim() && !/^TBA$/i.test(r.room);
    const mins = t => t.hour * 60 + t.minute;
    const busy = new Map(); // day|room -> [[start, end]]
    const take = (r, room) => { const k = `${r.day}|${room}`; if (!busy.has(k)) busy.set(k, []); busy.get(k).push([mins(r.time.start), mins(r.time.end)]); };
    const free = (r, room) => !(busy.get(`${r.day}|${room}`) || []).some(([s, e]) => s < mins(r.time.end) && mins(r.time.start) < e);
    const usual = new Map(); // section -> rooms by how often the section uses them
    for (const r of all.filter(hasRoom)) {
      take(r, r.room);
      if (/LAB|WORKSHOP|CAMPUS/i.test(r.room) || /LAB|WORKSHOP/i.test(r.courseCode)) continue;
      if (!usual.has(r.section)) usual.set(r.section, new Map());
      const m = usual.get(r.section); m.set(r.room, (m.get(r.room) || 0) + 1);
    }
    const pool = [...new Set(all.filter(hasRoom).map(r => r.room).filter(x => !/LAB|WORKSHOP|CAMPUS/i.test(x)))];
    let filled = 0;
    for (const r of all.filter(x => !hasRoom(x) && x.time && x.time.start)) {
      const mine = [...(usual.get(r.section) || new Map()).entries()].sort((a, b) => b[1] - a[1]).map(([room]) => room);
      const room = [...mine, ...pool].find(x => free(r, x));
      if (!room) continue;
      take(r, room);
      await db.collection('timetables').updateOne({ _id: r._id }, { $set: { room } });
      filled++;
    }
    if (filled) console.log(`Rooms filled for ${filled} classes that had none`);
  }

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
        const { first, last } = facultyName(facultyIdx);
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
      const { first, last } = facultyName(facultyIdx);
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

  // ---- History: past and upcoming changes, notifications and announcements ----
  await dir.reload();
  const personaIds = new Set(personaDocs.map(p => String(p._id)));
  const asActor = doc => ({ id: String(doc._id || doc.id), name: doc.name });
  const tnmDoc = personaDocs.find(p => p.role === 'teacher' && p.department === 'Mathematics');
  const evsDoc = personaDocs.find(p => p.role === 'teacher' && p.department === 'Environmental Science');
  const weekFrom = T.weekStart(todayKey);
  const allOccs = await occurrences.getOccurrences({ from: T.addDays(weekFrom, -7), to: T.addDays(weekFrom, 4), includeTeachers: false });
  const pastOccs = allOccs.filter(o => new Date(o.endsAt).getTime() < nowMs).sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt));
  // Upcoming changes start at least 2 h from now, so the live demo class stays untouched
  const futureOccs = allOccs.filter(o => new Date(o.startsAt).getTime() > nowMs + 2 * 3600000).sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const roomPool = (dir.rooms || []).filter(r => /^[A-Z0-9-]{3,}$/.test(r) && !/LAB|WL|WORKSHOP|CAMPUS/i.test(r)); // classrooms only
  const otherRoom = cur => { for (let i = 0; i < 20; i++) { const r = pick(roomPool); if (r && r !== cur) return r; } return 'B-305'; };
  const used = new Set();

  async function addChange(occ, actor, type, extra = {}, createdAt, { readShare = 1, personaUnread = false } = {}) {
    if (!occ || used.has(occ.id)) return null;
    used.add(occ.id);
    createdAt = new Date(Math.min(createdAt.getTime(), nowMs - 5 * 60000));
    const doc = {
      type, status: 'active', slotKey: occ.slotKey, date: occ.date, scheme: occ.scheme, section: occ.section,
      courseCode: occ.courseCode, courseName: occ.courseName,
      original: { startsAt: new Date(occ.startsAt), endsAt: new Date(occ.endsAt), room: occ.room },
      createdBy: { id: new mongoose.Types.ObjectId(actor.id), model: 'Student', role: 'teacher', name: actor.name },
      seedTag: TAG, createdAt, updatedAt: createdAt, reason: extra.reason
    };
    if (type === 'room_changed') doc.next = { date: occ.date, startsAt: new Date(occ.startsAt), endsAt: new Date(occ.endsAt), room: extra.room || otherRoom(occ.room) };
    if (type === 'late') doc.lateMinutes = extra.lateMinutes || 10;
    const o = await ClassOverride().create(doc);
    await alerts.notifyChange(o.toObject(), occ, { id: actor.id, name: actor.name, role: 'teacher' }, { silent: true, createdAt, readAt: new Date(createdAt.getTime() + 10 * 60000), seedTag: TAG });
    const ns = await Notification().find({ 'data.overrideId': String(o._id) }, { _id: 1, recipient: 1 }).lean();
    const unread = ns.filter(n => personaIds.has(String(n.recipient)) ? personaUnread : rand() > readShare).map(n => n._id);
    if (unread.length) await Notification().updateMany({ _id: { $in: unread } }, { $set: { readAt: null } });
    return o;
  }
  const hoursBefore = (occ, h) => new Date(new Date(occ.startsAt).getTime() - h * 3600000);
  const hoursAgo = h => new Date(nowMs - h * 3600000);
  const taughtBy = (doc, list) => list.filter(o => dir.pairsOf(doc._id).has(dir.pairKey(o.courseCode, o.section)));
  const ofSection = (sec, list) => list.filter(o => o.section === sec);

  // Dr. Rakesh Panda: a full history, plus two upcoming changes he can still undo
  if (tnmDoc) {
    const me = asActor(tnmDoc);
    const past = taughtBy(tnmDoc, pastOccs);
    const b16 = past.filter(o => o.section === 'B16');
    const rest = past.filter(o => o.section !== 'B16');
    await addChange(b16[0], me, 'room_changed', { room: 'B-305', reason: 'Projector not working in the usual room' }, hoursBefore(b16[0] || {}, 3));
    await addChange(rest[0], me, 'cancelled', { reason: 'Official duty' }, hoursBefore(rest[0] || {}, 20));
    await addChange(b16[1], me, 'late', { lateMinutes: 10, reason: 'Stuck in traffic' }, hoursBefore(b16[1] || {}, 0.3));
    await addChange(rest[2], me, 'late', { lateMinutes: 5, reason: 'Previous class overran' }, hoursBefore(rest[2] || {}, 0.2), { readShare: 0.9 });
    await addChange(rest[4], me, 'room_changed', { reason: 'AC not working in the usual room' }, hoursBefore(rest[4] || {}, 2), { readShare: 0.85 });
    await addChange(rest[6], me, 'cancelled', { reason: 'Attending a workshop at KIIT TBI' }, hoursBefore(rest[6] || {}, 26), { readShare: 0.95 });
    await addChange(rest[8], me, 'late', { lateMinutes: 15, reason: 'Faculty meeting ran long' }, hoursBefore(rest[8] || {}, 0.25), { readShare: 0.8 });
    const fut = taughtBy(tnmDoc, futureOccs).filter(o => o.section !== 'B16' || o.date !== todayKey);
    const f1 = fut.find(o => o.section !== 'B16' && T.weekdayOf(o.date) >= 4);
    await addChange(f1, me, 'room_changed', { reason: 'Smart-board room booked for a demo lecture' }, hoursAgo(5), { readShare: 0.6 });
    const f2 = fut.find(o => o.section !== 'B16' && o !== f1 && T.weekdayOf(o.date) === 5);
    await addChange(f2, me, 'cancelled', { reason: 'Presenting a paper at NIT Rourkela' }, hoursAgo(20), { readShare: 0.75 });
  }
  if (evsDoc) {
    const me = asActor(evsDoc);
    const past = taughtBy(evsDoc, pastOccs);
    await addChange(past[0], me, 'cancelled', { reason: 'Unwell' }, hoursBefore(past[0] || {}, 15), { readShare: 0.9 });
    await addChange(past[3], me, 'late', { lateMinutes: 10, reason: 'Stuck in traffic' }, hoursBefore(past[3] || {}, 0.3));
    await addChange(past[6], me, 'room_changed', { reason: 'Seminar hall needed for a guest lecture' }, hoursBefore(past[6] || {}, 4), { readShare: 0.85 });
    const fut = taughtBy(evsDoc, futureOccs);
    await addChange(fut[1], me, 'room_changed', { reason: 'Field visit briefing in the seminar hall' }, hoursAgo(3), { readShare: 0.5 });
  }

  // Upcoming changes the student personas will see on their week (unread, so they show as new)
  const teacherOf = occ => { const t = dir.teachersFor(occ.courseCode, occ.section).find(x => !x.isPersona) || dir.teachersFor(occ.courseCode, occ.section)[0]; return t ? { id: String(t.id), name: t.name } : null; };
  const b16Future = ofSection('B16', futureOccs).filter(o => o.courseCode !== 'T&NM');
  const b16Today = b16Future.find(o => o.date === todayKey);
  if (b16Today && teacherOf(b16Today)) await addChange(b16Today, teacherOf(b16Today), 'room_changed', { reason: 'Lab equipment being serviced' }, hoursAgo(1), { readShare: 0.4, personaUnread: true });
  const b16Wed = b16Future.find(o => o.date !== todayKey && !used.has(o.id));
  if (b16Wed && teacherOf(b16Wed)) await addChange(b16Wed, teacherOf(b16Wed), 'late', { lateMinutes: 15, reason: 'Coming from another campus' }, hoursAgo(6), { readShare: 0.55, personaUnread: true });
  const b16Fri = b16Future.find(o => T.weekdayOf(o.date) === 5 && !used.has(o.id));
  if (b16Fri && teacherOf(b16Fri)) await addChange(b16Fri, teacherOf(b16Fri), 'cancelled', { reason: 'Faculty on approved leave' }, hoursAgo(9), { readShare: 0.7 });
  for (const o of ofSection('A1', futureOccs).filter((x, i) => i === 1 || i === 4)) {
    const t = teacherOf(o);
    if (t) await addChange(o, t, rand() > 0.5 ? 'room_changed' : 'late', { lateMinutes: 10, reason: pick(['Room double-booked', 'Previous class overran', 'Projector not working']) }, hoursAgo(4 + rand() * 10), { readShare: 0.6, personaUnread: true });
  }

  // Changes by other faculty across the institute, so the office log and charts look like a real week
  const REASONS = {
    cancelled: ['Official duty', 'Faculty on approved leave', 'Unwell', 'Attending a conference', 'University event in the hall'],
    late: ['Stuck in traffic', 'Previous class overran', 'Coming from another campus', 'Faculty meeting ran long'],
    room_changed: ['Projector not working', 'AC not working', 'Room double-booked', 'Smart-board needed', 'Room under maintenance']
  };
  const coreSections = new Set(dir.sections.filter(s => /^[AB]\d+$/.test(s)));
  const others = list => list.filter(o => coreSections.has(o.section) && !['B16', 'A1'].includes(o.section));
  const pastPool = others(pastOccs);
  const futPool = others(futureOccs);
  for (let i = 0; i < 26; i++) {
    const future = i % 4 === 3;
    const occ = pick(future ? futPool : pastPool);
    if (!occ) continue;
    const t = teacherOf(occ);
    if (!t) continue;
    const type = pick(['cancelled', 'late', 'late', 'room_changed', 'room_changed']);
    const createdAt = future ? hoursAgo(1 + rand() * 30) : hoursBefore(occ, type === 'late' ? 0.3 : 1 + rand() * 20);
    await addChange(occ, t, type, { reason: pick(REASONS[type]), lateMinutes: pick([5, 10, 10, 15, 20]) }, createdAt, { readShare: 0.55 + rand() * 0.4 });
  }

  // Past reminders for the student personas (read), so their alert centre isn't empty
  for (const p of personaDocs.filter(x => x.role === 'student')) {
    const occs = pastOccs.filter(o => dir.pairsOf(p._id).has(dir.pairKey(o.courseCode, o.section)) && !used.has(o.id)).slice(0, 10);
    for (const o of occs) {
      await alerts.dispatch({
        recipients: [String(p._id)], type: 'reminder', severity: 'info', dedupeKey: `reminder:${o.id}:student`, seedTag: TAG, silent: true,
        createdAt: new Date(new Date(o.startsAt).getTime() - 10 * 60000), readAt: new Date(new Date(o.startsAt).getTime() - 9 * 60000),
        render: () => ({ title: `${o.courseCode} in 10 min · ${o.room ? 'Room ' + o.room : 'Room TBA'}`, body: `${o.courseName} starts at ${T.fmtTime(o.startsAt)}${o.room ? ' in ' + o.room : ''}.` }),
        data: { occurrenceId: o.id, courseCode: o.courseCode, section: o.section, date: o.date, startsAt: o.startsAt, room: o.room, leadMinutes: 10 }
      });
    }
  }
  // ...and for the teacher personas, 15 minutes before
  for (const p of personaDocs.filter(x => x.role === 'teacher')) {
    const occs = pastOccs.filter(o => dir.pairsOf(p._id).has(dir.pairKey(o.courseCode, o.section)) && !used.has(o.id)).slice(0, 6);
    for (const o of occs) {
      await alerts.dispatch({
        recipients: [String(p._id)], type: 'reminder', severity: 'info', dedupeKey: `reminder:${o.id}:teacher`, seedTag: TAG, silent: true,
        createdAt: new Date(new Date(o.startsAt).getTime() - 15 * 60000), readAt: new Date(new Date(o.startsAt).getTime() - 14 * 60000),
        render: () => ({ title: `${o.courseCode} · ${o.section} in 15 min`, body: `${o.courseName} starts at ${T.fmtTime(o.startsAt)}${o.room ? ' in ' + o.room : ''}.` }),
        data: { occurrenceId: o.id, courseCode: o.courseCode, section: o.section, date: o.date, startsAt: o.startsAt, room: o.room, leadMinutes: 15 }
      });
    }
  }

  // Notice board
  const ANNS = [
    { h: 2, title: 'Wi-Fi maintenance in Campus 3 this Saturday', body: 'KIIT-WiFi will be unavailable in Campus 3 from 8 AM to 1 PM on Saturday for an upgrade. Download any study material you need beforehand.', severity: 'warning', category: 'facility', audience: { type: 'all' }, unread: true },
    { h: 5, title: 'KIIT Fest 2026: registrations are open', body: 'Register for cultural, technical and sports events on the KIIT Fest portal by 20 December. Teams of up to 4 students.', severity: 'info', category: 'event', audience: { type: 'all' }, unread: true },
    { h: 8, title: 'Faculty meeting: Thursday, 4:00 PM', body: 'All first-year faculty: review of mid-semester preparation in the Campus 3 auditorium. Please bring your attendance summaries.', severity: 'info', category: 'academic', audience: { type: 'teachers' } },
    { h: 26, title: 'Mid-semester exams from 14 December', body: 'The Spring 2026 mid-semester schedule is now on the notice board. Classes continue as per timetable until the exam week. Admit cards will be available in the KIIT portal from 11 December.', severity: 'warning', category: 'exam', audience: { type: 'all' }, pinned: true },
    { h: 30, title: 'B16: extra T&NM doubt-clearing session', body: 'Dr. Rakesh Panda will hold a doubt-clearing session for Section B16 on Saturday at 10 AM in Room 406. Attendance is optional.', severity: 'info', category: 'academic', audience: { type: 'sections', sections: ['B16'] } },
    { h: 50, title: 'Scheme B: lab coats mandatory from Monday', body: 'All Scheme B students must carry lab coats for Physics and Chemistry labs from Monday. Students without one will not be allowed into the lab.', severity: 'warning', category: 'academic', audience: { type: 'scheme', scheme: 'B' } },
    { h: 74, title: 'Campus closed on 25 December', body: 'The university will remain closed on Friday, 25 December for Christmas. Classes resume as usual on Monday.', severity: 'info', category: 'holiday', audience: { type: 'all' } },
    { h: 98, title: 'Central library open till midnight during exams', body: 'From 10 December to 24 December the central library will stay open until 12 midnight. Carry your KIIT ID card.', severity: 'info', category: 'facility', audience: { type: 'all' } },
    { h: 140, title: 'Internal hackathon: register your team', body: 'The internal round for Smart India Hackathon is on 19 December. Register your team of 6 with a faculty mentor by 15 December.', severity: 'info', category: 'event', audience: { type: 'all' } }
  ];
  const { resolveAudience } = require('../services/broadcastService');
  for (const a of ANNS) {
    const created = hoursAgo(a.h);
    const resolved = resolveAudience(a.audience);
    const ann = await Announcement().create({
      title: a.title, body: a.body, severity: a.severity, category: a.category, audience: a.audience, pinned: !!a.pinned,
      createdBy: { id: admin._id, model: 'User', role: 'admin', name: admin.name }, seedTag: TAG, createdAt: created, updatedAt: created,
      recipientCount: resolved.students.size + resolved.teachers.size
    });
    const ids = [...resolved.students, ...resolved.teachers].filter(id => dir.person(id) && dir.person(id).isPersona);
    await alerts.dispatch({ recipients: ids, type: 'broadcast', severity: a.severity, dedupeKey: `broadcast:${ann._id}`, seedTag: TAG, silent: true, createdAt: created, readAt: a.unread ? null : created, render: () => ({ title: a.title, body: a.body }), data: { announcementId: String(ann._id) } });
  }
  // A few alerts for the timetable office, so its bell and alert centre aren't empty
  const officeNote = (h, type, severity, title, body, unread = false) => {
    const at = hoursAgo(h);
    return { recipient: admin._id, recipientModel: 'User', recipientRole: 'admin', type, severity, title, body, data: {}, dedupeKey: `office:${title}`, readAt: unread ? null : at, ackAt: null, seedTag: TAG, createdAt: at, updatedAt: at };
  };
  await Notification().collection.insertMany([
    officeNote(0.5, 'system', 'warning', '2 class groups have no teacher', 'SY · A29 and WORKSHOP · A30 have no faculty assigned. Students still get reminders; assign a teacher so faculty alerts work too.', true),
    officeNote(1, 'room_changed', 'info', 'PL(T) lab · B16 moved to another room', 'Dr. Tapas Biswal moved today\'s 11:20 AM lab. 60 students were alerted.', true),
    officeNote(2, 'broadcast', 'info', 'Your notice reached 3,869 people', '"Wi-Fi maintenance in Campus 3 this Saturday" was delivered to every student and faculty member.'),
    officeNote(9, 'cancelled', 'warning', 'SCLS · B16 cancelled on Friday', 'Dr. Ananya Jena cancelled Friday\'s 8:00 AM class (approved leave). 60 students were alerted.'),
    officeNote(26, 'broadcast', 'info', 'Exam notice delivered', '"Mid-semester exams from 14 December" reached 3,869 people. 82% have seen it.'),
    officeNote(72, 'timetable_updated', 'info', 'Spring 2026 timetable is live', 'Scheme A and Scheme B are published for 142 sections. No room or section clashes found.')
  ]);
  console.log(`History: ${used.size} class changes, ${ANNS.length} announcements`);

  await AppState().updateOne({ key: 'seed' }, { $set: { value: { at: new Date(), students: insertedStudents.length, teachers: insertedTeachers.length } } }, { upsert: true });
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  await disconnectDatabase();
})().catch(async e => { console.error(e); process.exit(1); });

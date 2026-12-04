/**
 * In-memory directory of the timetable, people and who-attends-what.
 * Loaded at startup and reloaded after a seed or a timetable publish.
 * The data set is small (~1.3k classes, ~1k people), so lookups stay in memory.
 */
const { getTimetableModel } = require('../models/Timetable');
const { getStudentModel } = require('../models/Student');
const { getEnrollmentModel } = require('../models/Enrollment');
const { getTeacherAssignmentModel } = require('../models/TeacherAssignment');
const { getUserModel } = require('../models/User');
const N = require('./normalize');

const pairKey = (courseCode, section) => `${String(courseCode).toUpperCase()}|${String(section).toUpperCase()}`;

let data = emptyData();

function emptyData() {
  return {
    loadedAt: null,
    rows: [],
    rowsByDay: new Map(),       // day -> rows
    rowById: new Map(),
    pairStudents: new Map(),    // pair -> Set(studentId)
    pairTeachers: new Map(),    // pair -> Set(teacherId)
    userPairs: new Map(),       // personId -> Set(pair)
    people: new Map(),          // id -> person
    sectionScheme: new Map(),   // section -> 'A'|'B'
    sectionStudents: new Map(), // section -> Set(studentId) (home section)
    rooms: [],
    slots: { A: [], B: [] }     // distinct start/end per scheme
  };
}

async function reload() {
  const Timetable = getTimetableModel();
  const d = emptyData();

  const rows = await Timetable.find({ day: { $gte: 1, $lte: 5 } }).lean();
  for (const r of rows) {
    r.id = String(r._id);
    if (!r.slotKey) r.slotKey = N.slotKeyOf(r);
    if (!r.time.end || r.time.end.hour == null) r.time.end = { hour: r.time.start.hour + 1, minute: r.time.start.minute };
    d.rows.push(r);
    d.rowById.set(r.id, r);
    if (!d.rowsByDay.has(r.day)) d.rowsByDay.set(r.day, []);
    d.rowsByDay.get(r.day).push(r);
    d.sectionScheme.set(r.section, r.schema);
  }

  const roomSet = new Set();
  const slotSets = { A: new Map(), B: new Map() };
  for (const r of d.rows) {
    if (r.room) roomSet.add(r.room);
    const k = `${N.pad2(r.time.start.hour)}:${N.pad2(r.time.start.minute)}-${N.pad2(r.time.end.hour)}:${N.pad2(r.time.end.minute)}`;
    if (slotSets[r.schema]) slotSets[r.schema].set(k, (slotSets[r.schema].get(k) || 0) + 1);
  }
  d.rooms = [...roomSet].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  for (const s of ['A', 'B']) {
    // Only one-hour core slots are offered for rescheduling
    d.slots[s] = [...slotSets[s].entries()]
      .filter(([k, n]) => n >= 10)
      .map(([k]) => k)
      .filter(k => {
        const [a, b] = k.split('-');
        const [ah, am] = a.split(':').map(Number);
        const [bh, bm] = b.split(':').map(Number);
        return (bh * 60 + bm) - (ah * 60 + am) === 60;
      })
      .sort();
  }

  const people = await getStudentModel().find({ isActive: true }, { password: 0 }).lean();
  for (const p of people) {
    d.people.set(String(p._id), {
      id: String(p._id), name: p.name, email: p.email, role: p.role, model: 'Student',
      studentId: p.studentId, scheme: p.scheme, homeSection: p.homeSection,
      department: p.department, designation: p.designation, isPersona: !!p.isPersona
    });
    if (p.role === 'student' && p.homeSection) {
      if (!d.sectionStudents.has(p.homeSection)) d.sectionStudents.set(p.homeSection, new Set());
      d.sectionStudents.get(p.homeSection).add(String(p._id));
    }
  }
  const admins = await getUserModel().find({ isActive: true }, { password: 0 }).lean();
  for (const a of admins) {
    d.people.set(String(a._id), { id: String(a._id), name: a.name || a.username, username: a.username, email: a.email, role: 'admin', model: 'User' });
  }

  const enrollments = await getEnrollmentModel().find({ isActive: true, section: { $ne: null } }, { student: 1, courseCode: 1, section: 1 }).lean();
  for (const e of enrollments) {
    const sid = String(e.student);
    if (!d.people.has(sid)) continue;
    const k = pairKey(e.courseCode, e.section);
    if (!d.pairStudents.has(k)) d.pairStudents.set(k, new Set());
    d.pairStudents.get(k).add(sid);
    if (!d.userPairs.has(sid)) d.userPairs.set(sid, new Set());
    d.userPairs.get(sid).add(k);
  }

  const assignments = await getTeacherAssignmentModel().find({ isActive: true, section: { $ne: null } }, { teacher: 1, courseCode: 1, section: 1 }).lean();
  for (const a of assignments) {
    const tid = String(a.teacher);
    if (!d.people.has(tid)) continue;
    const k = pairKey(a.courseCode, a.section);
    if (!d.pairTeachers.has(k)) d.pairTeachers.set(k, new Set());
    d.pairTeachers.get(k).add(tid);
    if (!d.userPairs.has(tid)) d.userPairs.set(tid, new Set());
    d.userPairs.get(tid).add(k);
  }

  d.loadedAt = new Date();
  data = d;
  return stats();
}

function stats() {
  let students = 0, teachers = 0;
  for (const p of data.people.values()) {
    if (p.role === 'student') students++;
    else if (p.role === 'teacher') teachers++;
  }
  return { classes: data.rows.length, students, teachers, sections: data.sectionScheme.size, rooms: data.rooms.length, loadedAt: data.loadedAt };
}

function teachersFor(courseCode, section) {
  const set = data.pairTeachers.get(pairKey(courseCode, section));
  return set ? [...set].map(id => data.people.get(id)).filter(Boolean) : [];
}

function studentsFor(courseCode, section) {
  const set = data.pairStudents.get(pairKey(courseCode, section));
  return set ? [...set] : [];
}

function pairsOf(userId) {
  return data.userPairs.get(String(userId)) || new Set();
}

function sectionsOf(userId) {
  return [...new Set([...pairsOf(userId)].map(p => p.split('|')[1]))];
}

function person(id) {
  return data.people.get(String(id)) || null;
}

module.exports = {
  reload, stats, pairKey, teachersFor, studentsFor, pairsOf, sectionsOf, person,
  get rows() { return data.rows; },
  rowsForDay: day => data.rowsByDay.get(day) || [],
  rowById: id => data.rowById.get(String(id)) || null,
  get rooms() { return data.rooms; },
  get people() { return data.people; },
  slotsFor: scheme => data.slots[scheme] || [],
  schemeOf: section => data.sectionScheme.get(section) || null,
  get sections() { return [...data.sectionScheme.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); },
  homeSectionStudents: section => [...(data.sectionStudents.get(section) || [])]
};

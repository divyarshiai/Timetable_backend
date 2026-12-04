/**
 * Shared normaliser for timetable data.
 * Used by the cleaning script, the seed script and the upload pipeline, so the
 * same rules apply everywhere.
 */

const CORE_SECTION = /^[AB]\d{1,2}$/;

// Elective groups seen in the KIIT sheets. Rows in these groups are real classes.
const ELECTIVE_GROUPS = {
  NANO: 'Nanoscience', SM: 'Smart Materials', SPH: 'Space Physics', OT: 'Optical Technology',
  MD: 'Molecular Diagnostics', BCE: 'Basic Civil Engineering', BI: 'Bioinformatics',
  BIOM: 'Biomaterials', BME: 'Basic Mechanical Engineering', IQT: 'Intro to Quantum Technology',
  CIE: 'Civil Infrastructure Elective', EM: 'Engineering Mathematics Elective', FL: 'Foreign Language',
  SST: 'Science, Society & Technology', CEP: 'Community Engagement Project'
};

// Friendly names for core course codes
const COURSE_NAMES = {
  'T&NM': 'Transforms & Numerical Methods',
  PHY: 'Physics',
  'PHY LAB': 'Physics Lab',
  CHEM: 'Chemistry',
  'CHEM LAB': 'Chemistry Lab',
  EVS: 'Environmental Science',
  ENG: 'English',
  SCLS: 'Science of Living Systems',
  'PL(T) & PROGRAMMING LAB': 'Programming (Theory & Lab)',
  'ED & GRAPHICS': 'Engineering Drawing & Graphics',
  BEE: 'Basic Electrical Engineering',
  BETC: 'Basic Electronics',
  'E MECH': 'Engineering Mechanics',
  'E MECH LAB': 'Engineering Mechanics Lab',
  'ENGG LAB': 'Engineering Lab',
  'COMM LAB': 'Communication Lab',
  SY: 'Sustainability',
  WORKSHOP: 'Workshop'
};

const COURSE_ALIASES = {
  'T& NM': 'T&NM',
  'T &NM': 'T&NM',
  'T & NM': 'T&NM',
  TNM: 'T&NM',
  'ED & GRAPHICS ]': 'ED & GRAPHICS',
  'ED&GRAPHICS': 'ED & GRAPHICS',
  'PHYLAB': 'PHY LAB'
};

/** Split "T&NM[11.20]" into { base: "T&NM", note: "11.20" } */
function splitAnnotation(value) {
  const str = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  const notes = [];
  const base = str.replace(/\[+([^\]]*)\]?/g, (m, inner) => {
    if (inner.trim()) notes.push(inner.trim());
    return '';
  }).replace(/\s+\]$/, '').trim();
  return { base, note: notes.length ? notes.join(' · ') : null };
}

function normalizeCourseCode(code) {
  const { base, note } = splitAnnotation(code);
  let c = base.toUpperCase().replace(/\.$/, '').replace(/\s+/g, ' ').trim();
  c = c.replace(/\s*\]$/, '').trim();
  if (COURSE_ALIASES[c]) c = COURSE_ALIASES[c];
  return { code: c, note };
}

function electiveGroupOf(code) {
  const m = /^([A-Z]+)-\d+$/.exec(String(code || '').toUpperCase());
  return m && ELECTIVE_GROUPS[m[1]] ? m[1] : null;
}

function courseDisplayName(code, fallback) {
  if (COURSE_NAMES[code]) return COURSE_NAMES[code];
  const group = electiveGroupOf(code);
  if (group) return `${ELECTIVE_GROUPS[group]} (${code})`;
  const { base } = splitAnnotation(fallback || code);
  return base || code;
}

/** Is this a real section (core A1–B31 or an elective group like NANO-1)? */
function isValidSection(section) {
  const s = String(section || '').toUpperCase();
  return CORE_SECTION.test(s) || electiveGroupOf(s) !== null;
}

function isCoreSection(section) {
  return CORE_SECTION.test(String(section || '').toUpperCase());
}

const COURSE_LIKE_ROOMS = new Set(['BEE', 'BETC', 'CHEM', 'ENG', 'E MECH', 'E. MECH', 'PHY', 'EVS', 'SCLS']);

/**
 * Clean a room value. Returns { room, note, problem }.
 * room is '' when the value is not a usable room (course name, junk, empty).
 */
function normalizeRoom(value) {
  if (value && typeof value === 'object') return { room: '', note: null, problem: 'invalid' };
  const { base, note } = splitAnnotation(value);
  let r = base.toUpperCase().replace(/\.$/, '').trim();
  if (!r || r === '[OBJECT OBJECT]') return { room: '', note, problem: r ? 'invalid' : 'missing' };
  if (COURSE_LIKE_ROOMS.has(r)) return { room: '', note, problem: 'course_in_room' };
  if (electiveGroupOf(r)) return { room: '', note, problem: 'course_in_room' };
  // C-12 -> C12, E-105 -> E105 (but keep B-201 style, which is the campus convention)
  r = r.replace(/^([CE])-(\d+)$/, '$1$2');
  return { room: r, note, problem: null };
}

/** Rooms that legitimately host several groups at once */
function isSharedRoom(room) {
  return /^(CAMPUS-\d+|LT-\d+)$/i.test(String(room || ''));
}

function pad2(n) { return String(n).padStart(2, '0'); }

function slotKeyOf(entry) {
  const scheme = entry.schema || entry.scheme || '';
  const t = entry.time && entry.time.start ? `${pad2(entry.time.start.hour)}:${pad2(entry.time.start.minute)}` : '--:--';
  return `${scheme}|${String(entry.section || '').toUpperCase()}|${entry.day}|${t}|${String(entry.courseCode || '').toUpperCase()}`;
}

module.exports = {
  ELECTIVE_GROUPS,
  COURSE_NAMES,
  splitAnnotation,
  normalizeCourseCode,
  normalizeRoom,
  electiveGroupOf,
  courseDisplayName,
  isValidSection,
  isCoreSection,
  isSharedRoom,
  slotKeyOf,
  pad2
};

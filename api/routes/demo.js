/**
 * Demo helpers (mounted at /api/demo). Only active when DEMO_MODE=1 and not in
 * production. One-click persona login additionally requires a direct loopback
 * request, unless DEMO_PUBLIC=1: a hosted demo with synthetic data only, where
 * anyone with the link may sign in as a persona.
 */
const express = require('express');
const router = express.Router();
const { authenticateToken, requireRole } = require('../../middleware/auth');
const { getStudentModel } = require('../../models/Student');
const { getUserModel } = require('../../models/User');
const { generateToken } = require('../../utils/jwt');
const clock = require('../../services/clock');
const reminders = require('../../services/reminderEngine');
const occurrences = require('../../services/occurrenceService');
const dir = require('../../services/directory');
const T = require('../../services/time');

const PUBLIC_DEMO = process.env.DEMO_MODE === '1' && process.env.DEMO_PUBLIC === '1';
const DEMO = PUBLIC_DEMO || (process.env.DEMO_MODE === '1' && process.env.NODE_ENV !== 'production');

function isLoopback(req) {
  const ip = (req.socket && req.socket.remoteAddress) || '';
  // A request relayed by a reverse proxy also arrives from loopback: not local
  if (req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || req.headers.forwarded) return false;
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

router.use((req, res, next) => {
  if (!DEMO) return res.status(404).json({ success: false, message: 'Demo mode is off' });
  next();
});

async function personas() {
  const admin = await getUserModel().findOne({ username: 'timetable.office' }, { password: 0 }).lean();
  const people = await getStudentModel().find({ isPersona: true }, { password: 0 }).sort({ role: -1, name: 1 }).lean();
  const list = [];
  if (admin) list.push({ key: 'admin', role: 'admin', name: admin.name || 'Timetable Office', subtitle: 'Timetable office · Admin', id: String(admin._id) });
  for (const p of people) {
    list.push({
      key: String(p._id), role: p.role, name: p.name,
      subtitle: p.role === 'teacher'
        ? `${p.designation || 'Faculty'} · ${[...new Set([...dir.pairsOf(p._id)].map(k => k.split('|')[0]))].slice(0, 2).join(', ')}`
        : `B.Tech · Section ${p.homeSection} · Scheme ${p.scheme}`,
      id: String(p._id)
    });
  }
  return list;
}

router.get('/config', async (req, res) => {
  res.json({ success: true, data: { demoMode: true, personas: await personas(), clock: clock.snapshot() } });
});

router.post('/login-as', async (req, res) => {
  if (!PUBLIC_DEMO && !isLoopback(req)) return res.status(403).json({ success: false, message: 'Persona login only works on this computer' });
  const key = String((req.body || {}).key || '');
  const list = await personas();
  const p = list.find(x => x.key === key);
  if (!p) return res.status(404).json({ success: false, message: 'Unknown persona' });
  if (p.role === 'admin') {
    const u = await getUserModel().findById(p.id).lean();
    return res.json({ success: true, token: generateToken(u._id, u.username, 'admin'), user: { id: String(u._id), name: u.name || u.username, role: 'admin', username: u.username, email: u.email } });
  }
  const s = await getStudentModel().findById(p.id).lean();
  res.json({ success: true, token: generateToken(s._id, s.email, s.role), user: { id: String(s._id), name: s.name, role: s.role, email: s.email, studentId: s.studentId } });
});

router.get('/clock', (req, res) => res.json({ success: true, data: clock.snapshot() }));

router.post('/clock', authenticateToken, requireRole('admin'), async (req, res) => {
  try {
    res.json({ success: true, data: await clock.set(req.body || {}) });
  } catch (e) {
    res.status(400).json({ success: false, message: e.message });
  }
});

/** Handy jump targets: a few minutes before the next reminders for the personas */
router.get('/presets', authenticateToken, requireRole('admin'), async (req, res) => {
  const nowKey = T.dateKeyOf(clock.now());
  const people = await getStudentModel().find({ isPersona: true }).lean();
  const presets = [];
  for (const p of people) {
    const occs = await occurrences.getOccurrences({ from: nowKey, to: T.addDays(nowKey, 6), pairs: dir.pairsOf(p._id), includeTeachers: false });
    const next = occs.find(o => o.phase === 'upcoming' && !occurrences.OFF_STATUSES.has(o.status));
    if (!next) continue;
    const lead = p.role === 'teacher' ? 15 : 10;
    const at = new Date(next.startsAt).getTime() - (lead * 60000) - 30000;
    presets.push({ label: `30s before ${p.name.replace(/^(Dr|Prof)\.\s*/, '').split(' ')[0]}'s ${next.courseCode} reminder`, at: new Date(Math.max(at, clock.now())).toISOString(), occurrenceId: next.id, role: p.role });
  }
  res.json({ success: true, data: presets });
});

router.post('/reload', authenticateToken, requireRole('admin'), async (req, res) => {
  const stats = await dir.reload();
  require('../../services/realtime').refreshRooms();
  res.json({ success: true, data: stats });
});

router.post('/fire-reminder', authenticateToken, requireRole('admin'), async (req, res) => {
  const r = await reminders.fireNow(String((req.body || {}).occurrenceId || ''));
  if (!r) return res.status(404).json({ success: false, message: 'Class not found' });
  res.json({ success: true, data: r });
});

module.exports = { router, DEMO };

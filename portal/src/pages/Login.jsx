import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { ArrowRight, BellRing, CalendarCheck2, Radio, ShieldCheck, GraduationCap, Presentation, Building2, Loader2, Lock, Mail, Sparkles } from 'lucide-react';
import { get, post, setSession } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Avatar, spring, stagger } from '../components/ui';

const ROLE = {
  admin: { label: 'Timetable office', icon: Building2, grad: 'from-primary to-violet', blurb: 'Upload timetables, broadcast, watch everything live' },
  teacher: { label: 'Faculty', icon: Presentation, grad: 'from-sky-500 to-primary', blurb: 'Change room, reschedule, cancel in two taps' },
  student: { label: 'Student', icon: GraduationCap, grad: 'from-emerald-500 to-teal-500', blurb: 'Next class, live status, instant alerts' }
};

export default function Login() {
  const { login } = useApp();
  const nav = useNavigate();
  const [busy, setBusy] = useState(null);
  const [form, setForm] = useState({ id: '', password: '' });
  const { data: cfg, isLoading } = useQuery({ queryKey: ['demo-config'], queryFn: () => get('/demo/config'), retry: false });

  const finish = async (token, fallbackUser) => {
    setSession({ token, user: fallbackUser });
    const me = await get('/me');
    login({ token, user: me.user });
    nav('/', { replace: true });
    toast.success(`Welcome, ${me.user.role === 'admin' ? me.user.name : (me.user.name || '').replace(/^(Dr|Prof)\.\s*/, '').split(' ')[0]} 👋`);
  };

  const asPersona = async p => {
    setBusy(p.key);
    try {
      const r = await post('/demo/login-as', { key: p.key });
      await finish(r.token, r.user);
    } catch (e) {
      toast.error(e.message);
      setSession(null);
    } finally { setBusy(null); }
  };

  const submit = async e => {
    e.preventDefault();
    setBusy('form');
    try {
      const isEmail = form.id.includes('@');
      const r = await post(isEmail ? '/auth/student-login' : '/auth/login', isEmail ? { email: form.id, password: form.password } : { username: form.id, password: form.password });
      await finish(r.token, r.user);
    } catch (err) {
      toast.error(err.message || 'Sign-in failed');
      setSession(null);
    } finally { setBusy(null); }
  };

  const personas = cfg?.personas || [];
  const groups = ['admin', 'teacher', 'student'].map(role => ({ role, people: personas.filter(p => p.role === role) })).filter(g => g.people.length);

  return (
    <div className="min-h-full grid lg:grid-cols-[1.05fr_1fr] bg-bg">
      {/* Brand panel */}
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden p-12 text-white">
        <div className="absolute inset-0 bg-[linear-gradient(120deg,#312E81,#4F46E5,#7C3AED,#4F46E5)] bg-[length:300%_300%] animate-gradient" />
        <div className="absolute inset-0 opacity-[0.12]" style={{ backgroundImage: 'radial-gradient(white 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-fuchsia-400/30 blur-3xl" />
        <div className="absolute -left-20 bottom-0 h-80 w-80 rounded-full bg-sky-400/25 blur-3xl" />
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-kiit" />

        <motion.div className="relative flex items-center gap-3" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
          <div className="h-14 w-14 rounded-2xl bg-white grid place-items-center shadow-xl"><img src="/kiit-logo.png" alt="KIIT" className="h-10 w-10 object-contain" /></div>
          <div>
            <div className="font-display font-extrabold text-xl leading-tight">KIIT Class Alerts</div>
            <div className="text-sm text-white/70">Kalinga Institute of Industrial Technology</div>
          </div>
        </motion.div>

        <div className="relative">
          <motion.h1 className="font-display text-5xl xl:text-6xl font-extrabold leading-[1.05]" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1, ...spring.gentle }}>
            Every class change,<br />
            <span className="bg-gradient-to-r from-amber-200 via-pink-200 to-sky-200 bg-clip-text text-transparent">in every pocket,</span><br />
            in one second.
          </motion.h1>
          <motion.p className="mt-5 text-white/75 max-w-md text-[15px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>
            Upload the timetable once. Students and faculty always know where and when the next class is, and get alerted the moment anything changes.
          </motion.p>
          <PreviewStack />
        </div>

        <div className="relative flex flex-wrap gap-2 text-xs">
          {[[Radio, 'Real-time'], [BellRing, '10-min reminders'], [CalendarCheck2, 'Clash-free rescheduling'], [ShieldCheck, 'Runs fully offline']].map(([I, t]) => (
            <span key={t} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur px-3 h-8 border border-white/15"><I className="h-3.5 w-3.5" />{t}</span>
          ))}
        </div>
      </div>

      {/* Sign-in panel */}
      <div className="relative flex items-center justify-center p-5 sm:p-10 mesh-bg">
        <div className="w-full max-w-[460px] min-w-0">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <img src="/kiit-logo.png" className="h-12 w-12" alt="KIIT" />
            <div><div className="font-display font-extrabold text-lg">KIIT Class Alerts</div><div className="text-xs text-ink-3">Timetable & live class status</div></div>
          </div>
          <img src="/kiit-university.jpg" alt="Kalinga Institute of Industrial Technology" className="hidden lg:block h-16 mb-8 mix-blend-multiply dark:mix-blend-normal dark:bg-white dark:rounded-lg dark:p-1" />
          <h2 className="text-3xl font-extrabold">Sign in</h2>
          <p className="text-ink-2 text-sm mt-1">{cfg?.demoMode ? 'Pick a demo profile for one-click access, or use your account.' : 'Use your KIIT account.'}</p>

          {isLoading && <div className="mt-6 space-y-3">{[0, 1, 2].map(i => <div key={i} className="skeleton h-16 !rounded-2xl" />)}</div>}

          {groups.length > 0 && (
            <motion.div className="mt-6 space-y-5" variants={stagger.container} initial="hidden" animate="show">
              {groups.map(g => {
                const R = ROLE[g.role];
                return (
                  <motion.div key={g.role} variants={stagger.item}>
                    <div className="flex items-center gap-2 mb-2 min-w-0">
                      <div className={`h-6 w-6 rounded-lg bg-gradient-to-br ${R.grad} grid place-items-center`}><R.icon className="h-3.5 w-3.5 text-white" /></div>
                      <div className="text-xs font-bold uppercase tracking-wider text-ink-2 whitespace-nowrap">{R.label}</div>
                      <div className="text-[11px] text-ink-3 truncate min-w-0 hidden sm:block">· {R.blurb}</div>
                    </div>
                    <div className="grid gap-2">
                      {g.people.map(p => (
                        <motion.button key={p.key} onClick={() => asPersona(p)} disabled={!!busy} whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} transition={spring.snappy}
                          className="group relative card !rounded-2xl flex items-center gap-3 p-3 text-left hover:shadow-lift hover:border-primary/40 transition-shadow overflow-hidden">
                          <div className={`absolute inset-y-0 left-0 w-1 bg-gradient-to-b ${R.grad} opacity-0 group-hover:opacity-100 transition`} />
                          <Avatar name={p.name} size={42} />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-[15px] truncate">{p.name}</div>
                            <div className="text-xs text-ink-3 truncate">{p.subtitle}</div>
                          </div>
                          {busy === p.key ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : <ArrowRight className="h-5 w-5 text-ink-3 group-hover:text-primary group-hover:translate-x-1 transition" />}
                        </motion.button>
                      ))}
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          )}

          <div className="flex items-center gap-3 my-6"><div className="h-px flex-1 bg-line" /><span className="text-[11px] font-semibold text-ink-3 uppercase tracking-wider">or with your account</span><div className="h-px flex-1 bg-line" /></div>

          <form onSubmit={submit} className="space-y-3">
            <div className="relative"><Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-3" /><input className="input !pl-10" placeholder="Email or admin username" value={form.id} onChange={e => setForm({ ...form, id: e.target.value })} autoComplete="username" /></div>
            <div className="relative"><Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-3" /><input className="input !pl-10" type="password" placeholder="Password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} autoComplete="current-password" /></div>
            <button className="btn-primary w-full !h-11" disabled={!form.id || !form.password || !!busy}>{busy === 'form' ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Sign in <ArrowRight className="h-4 w-4" /></>}</button>
          </form>
          {cfg?.demoMode && <p className="mt-5 text-[11px] text-ink-3 flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-violet" />Demo mode · one-click profiles work only on this computer.</p>}
        </div>
      </div>
    </div>
  );
}

/** Floating preview of what alerts look like */
function PreviewStack() {
  const cards = [
    { c: 'bg-room', t: 'Room changed', b: 'T&NM moved to B-305 · starts 10:00 AM' },
    { c: 'bg-live', t: 'Class is live', b: 'Physics · Room 406 · Dr. Tapas Biswal' },
    { c: 'bg-rescheduled', t: 'Rescheduled', b: 'EVS moved to Tue 2:00 PM, C12' }
  ];
  return (
    <div className="relative mt-10 h-52 max-w-md">
      {cards.map((x, i) => (
        <motion.div key={i} className="absolute left-0 right-0 rounded-2xl bg-white/95 text-slate-900 p-4 shadow-2xl flex items-center gap-3"
          style={{ top: i * 68, zIndex: 3 - i }}
          initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1 - i * 0.12, y: [0, -4, 0] }} transition={{ opacity: { delay: 0.5 + i * 0.15 }, y: { duration: 5, repeat: Infinity, delay: i * 0.6 } }}>
          <span className={`h-9 w-9 rounded-xl ${x.c} grid place-items-center text-white`}><BellRing className="h-4 w-4" /></span>
          <div><div className="text-sm font-bold">{x.t}</div><div className="text-xs text-slate-500">{x.b}</div></div>
        </motion.div>
      ))}
    </div>
  );
}

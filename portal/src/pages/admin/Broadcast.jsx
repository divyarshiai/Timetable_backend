import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { toast } from 'sonner';
import confetti from 'canvas-confetti';
import { Megaphone, Users, GraduationCap, Presentation, Globe2, Layers, BookOpen, Send, Loader2, AlertTriangle, Info, Siren, Ban, X, Check } from 'lucide-react';
import { get, post } from '../../lib/api';
import { useNow } from '../../context/AppContext';
import { relTime, dateKey, weekdayOf, addDays, fmtDay, atIST } from '../../lib/time';
import { AnimatedNumber, PageBanner, spring } from '../../components/ui';
import { CATEGORY } from '../Notices';

const AUD = [
  { type: 'all', label: 'Everyone', icon: Globe2 },
  { type: 'scheme', label: 'Scheme', icon: Layers },
  { type: 'sections', label: 'Sections', icon: Users },
  { type: 'course', label: 'Course', icon: BookOpen },
  { type: 'teachers', label: 'Faculty only', icon: Presentation }
];
const SEV = [
  { v: 'info', label: 'Info', icon: Info, cls: 'border-primary text-primary bg-primary/10' },
  { v: 'warning', label: 'Important', icon: AlertTriangle, cls: 'border-rescheduled text-rescheduled bg-rescheduled/10' },
  { v: 'critical', label: 'Urgent', icon: Siren, cls: 'border-cancelled text-cancelled bg-cancelled/10' }
];
const TEMPLATES = [
  { title: 'Friday afternoon classes cancelled: Sports Meet', body: 'All classes after 2:00 PM on Friday are cancelled for the annual sports meet. Morning classes run as usual.', severity: 'critical', cancel: true },
  { title: 'Campus Wi-Fi maintenance tonight', body: 'Wi-Fi will be down from 11 PM to 1 AM for maintenance.', severity: 'info' },
  { title: 'Guest lecture in Campus-3 auditorium', body: 'All Scheme A students are invited to a guest lecture on AI in engineering at 4 PM.', severity: 'warning' }
];

export default function Broadcast() {
  const qc = useQueryClient();
  const now = useNow(30000);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [severity, setSeverity] = useState('info');
  const [category, setCategory] = useState('general');
  const [aud, setAud] = useState({ type: 'all', scheme: 'B', sections: [], courseCode: '' });
  const [cancelOn, setCancelOn] = useState(false);
  const [win, setWin] = useState(() => ({ date: nextFriday(now), from: '14:00', to: '18:00' }));
  const dir = useQuery({ queryKey: ['admin', 'directory'], queryFn: () => get('/admin/directory'), staleTime: 300000 });
  const history = useQuery({ queryKey: ['broadcasts'], queryFn: () => get('/broadcasts') });

  const audience = useMemo(() => ({ type: aud.type, ...(aud.type === 'scheme' ? { scheme: aud.scheme } : {}), ...(aud.type === 'sections' ? { sections: aud.sections } : {}), ...(aud.type === 'course' ? { courseCode: aud.courseCode } : {}) }), [aud]);
  const valid = aud.type !== 'sections' || aud.sections.length > 0;
  const preview = useQuery({ queryKey: ['bc-preview', audience], queryFn: () => post('/admin/broadcasts/preview', { audience }), enabled: valid && (aud.type !== 'course' || !!aud.courseCode) });

  const send = useMutation({
    mutationFn: () => post('/admin/broadcasts', { title, body, severity, category, audience, cancelWindow: cancelOn ? win : undefined }),
    onSuccess: r => {
      qc.invalidateQueries();
      confetti({ particleCount: 120, spread: 90, origin: { y: 0.6 }, colors: ['#12A150', '#4F46E5', '#7C3AED', '#F59E0B'], disableForReducedMotion: true });
      toast.success('Broadcast sent', { description: `${r.notified.toLocaleString('en-IN')} people alerted${r.cancelled ? ` · ${r.cancelled} classes cancelled` : ''}.` });
      setTitle(''); setBody(''); setCancelOn(false); setSeverity('info'); setCategory('general');
    },
    onError: e => toast.error(e.message)
  });

  const sections = dir.data?.sections || [];
  const courses = useMemo(() => [...new Set(sections.filter(s => s.core).flatMap(s => s.courses))].sort(), [sections]);

  return (
    <div>
      <PageBanner icon={Megaphone} eyebrow="Reach everyone in one second" title="Broadcast" subtitle="Announcements go to the bell, a toast, the notice board and the notification centre. Urgent ones show a banner."
        stats={[
          { icon: Send, label: 'Notices sent', value: history.data?.length || 0 },
          { icon: Users, label: 'People reached', value: (history.data || []).reduce((n, a) => n + (a.recipientCount || 0), 0) },
          { icon: AlertTriangle, label: 'Important', value: (history.data || []).filter(a => a.severity !== 'info').length },
          { icon: Globe2, label: 'Can reach now', value: preview.data?.total ?? 0 }
        ]} />
      <div className="grid gap-5 xl:grid-cols-[1fr_400px]">
        <div className="card !rounded-2xl p-5 sm:p-6 space-y-6">
          <div>
            <div className="label mb-2">Quick templates</div>
            <div className="flex flex-wrap gap-2">{TEMPLATES.map(t => <button key={t.title} onClick={() => { setTitle(t.title); setBody(t.body); setSeverity(t.severity); setCancelOn(!!t.cancel); if (t.cancel) setAud(a => ({ ...a, type: 'all' })); }} className="chip !h-8 !px-3 border border-line hover:border-primary/40 hover:text-primary text-ink-2">{t.title.split(':')[0]}</button>)}</div>
          </div>

          <div>
            <div className="label mb-2">Audience</div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {AUD.map(a => (
                <button key={a.type} onClick={() => setAud(x => ({ ...x, type: a.type }))} className={clsx('relative h-16 rounded-2xl border flex flex-col items-center justify-center gap-1 text-xs font-semibold transition', aud.type === a.type ? 'border-primary text-primary' : 'border-line text-ink-2 hover:border-primary/30')}>
                  {aud.type === a.type && <motion.span layoutId="aud-pick" className="absolute inset-0 rounded-2xl bg-primary/[0.07]" transition={spring.snappy} />}
                  <a.icon className="relative h-5 w-5" /><span className="relative">{a.label}</span>
                </button>
              ))}
            </div>
            <AnimatePresence mode="wait">
              <motion.div key={aud.type} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                {aud.type === 'scheme' && <div className="flex gap-2 mt-3">{['A', 'B'].map(s => <button key={s} onClick={() => setAud(x => ({ ...x, scheme: s }))} className={clsx('btn !h-9', aud.scheme === s ? 'bg-primary text-white' : 'btn-outline')}>Scheme {s}</button>)}</div>}
                {aud.type === 'sections' && <SectionPicker sections={sections} value={aud.sections} onChange={v => setAud(x => ({ ...x, sections: v }))} />}
                {aud.type === 'course' && <div className="flex flex-wrap gap-1.5 mt-3">{courses.map(c => <button key={c} onClick={() => setAud(x => ({ ...x, courseCode: c }))} className={clsx('chip !h-8 !px-3 border', aud.courseCode === c ? 'bg-primary text-white border-primary' : 'border-line text-ink-2')}>{c}</button>)}</div>}
              </motion.div>
            </AnimatePresence>
          </div>

          <div>
            <div className="label mb-2">Category</div>
            <div className="flex flex-wrap gap-2 mb-4">{Object.entries(CATEGORY).map(([k, c]) => <button key={k} type="button" onClick={() => setCategory(k)} className={clsx('chip !h-8 !px-3 border transition', category === k ? 'border-primary bg-primary/10 text-primary' : 'border-line text-ink-2 hover:border-primary/40')}><c.icon className="h-3.5 w-3.5" />{c.label}</button>)}</div>
            <div className="label mb-2">Priority</div>
            <div className="flex gap-2">{SEV.map(s => <button key={s.v} onClick={() => setSeverity(s.v)} className={clsx('btn !h-10 border', severity === s.v ? s.cls : 'border-line text-ink-2')}><s.icon className="h-4 w-4" />{s.label}</button>)}</div>
          </div>

          <div className="space-y-3">
            <div><div className="label mb-2">Title</div><input className="input" maxLength={140} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Classes cancelled on Friday afternoon" /></div>
            <div><div className="label mb-2">Message</div><textarea className="input !h-28 py-3 resize-none" maxLength={1000} value={body} onChange={e => setBody(e.target.value)} placeholder="Add details people need to know…" /></div>
          </div>

          <div className={clsx('rounded-2xl border p-4 transition', cancelOn ? 'border-cancelled/40 bg-cancelled/5' : 'border-line')}>
            <label className="flex items-center gap-3 cursor-pointer">
              <button type="button" role="switch" aria-checked={cancelOn} onClick={() => setCancelOn(!cancelOn)} className={clsx('relative h-6 w-11 rounded-full transition', cancelOn ? 'bg-cancelled' : 'bg-line')}>
                <motion.span layout transition={spring.snappy} className={clsx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow', cancelOn ? 'right-0.5' : 'left-0.5')} />
              </button>
              <span className="text-sm font-semibold flex items-center gap-1.5"><Ban className="h-4 w-4 text-cancelled" />Also cancel this audience's classes in a time window</span>
            </label>
            {cancelOn && (
              <div className="grid grid-cols-3 gap-2 mt-3">
                <input type="date" className="input" value={win.date} onChange={e => setWin({ ...win, date: e.target.value })} />
                <input type="time" className="input" value={win.from} onChange={e => setWin({ ...win, from: e.target.value })} />
                <input type="time" className="input" value={win.to} onChange={e => setWin({ ...win, to: e.target.value })} />
              </div>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <div className="card !rounded-2xl p-5 xl:sticky xl:top-20">
            <div className="label mb-3">Preview</div>
            <div className="rounded-2xl bg-surface-2 p-4 mb-4">
              <div className="card !rounded-2xl p-3.5 flex gap-3 shadow-lift">
                <div className={clsx('h-10 w-10 rounded-xl grid place-items-center shrink-0', severity === 'critical' ? 'bg-cancelled/10' : 'bg-violet/10')}><Megaphone className={clsx('h-5 w-5', severity === 'critical' ? 'text-cancelled' : 'text-violet')} /></div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2"><span className="text-[11px] font-bold uppercase tracking-wider text-violet">Announcement</span>{severity === 'critical' && <span className="chip !h-5 bg-cancelled text-white">Urgent</span>}</div>
                  <div className="font-semibold text-sm mt-0.5 break-words">{title || 'Your title appears here'}</div>
                  <div className="text-xs text-ink-2 mt-0.5 line-clamp-3 break-words">{body || 'Message preview'}</div>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center mb-4">
              <Count icon={Users} label="Total" value={preview.data?.total} />
              <Count icon={GraduationCap} label="Students" value={preview.data?.students} />
              <Count icon={Presentation} label="Faculty" value={preview.data?.teachers} />
            </div>
            {cancelOn && <div className="text-xs text-cancelled mb-3 flex items-center gap-1.5"><Ban className="h-3.5 w-3.5" />Classes on {fmtDay(atIST(win.date, 12))} from {win.from} to {win.to} will be cancelled.</div>}
            <button className={clsx('w-full !h-12', severity === 'critical' ? 'btn-danger' : 'btn-primary')} disabled={!title.trim() || !valid || send.isPending} onClick={() => send.mutate()}>
              {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Send to {preview.data ? preview.data.total.toLocaleString('en-IN') : '…'} people
            </button>
          </div>

          <div className="card !rounded-2xl overflow-hidden">
            <div className="px-5 h-12 flex items-center border-b border-line font-display font-bold text-sm">Sent</div>
            {(history.data || []).slice(0, 6).map(a => (
              <div key={a.id} className="px-5 py-3 border-b border-line/60 last:border-0">
                <div className="flex items-center gap-2 text-[11px] text-ink-3">{a.severity !== 'info' && <span className={clsx('chip !h-4', a.severity === 'critical' ? 'bg-cancelled text-white' : 'bg-rescheduled/15 text-rescheduled')}>{a.severity === 'critical' ? 'Urgent' : 'Important'}</span>}{relTime(a.createdAt, now)} · {a.recipientCount?.toLocaleString('en-IN')} people{a.cancelledCount ? ` · ${a.cancelledCount} cancelled` : ''}</div>
                <div className="text-sm font-semibold mt-0.5">{a.title}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Count({ icon: Icon, label, value }) {
  return <div className="rounded-xl bg-surface-2 py-3"><Icon className="h-4 w-4 mx-auto text-ink-3" /><div className="font-display text-xl font-extrabold mt-1">{value == null ? '–' : <AnimatedNumber value={value} />}</div><div className="text-[11px] text-ink-3">{label}</div></div>;
}

function SectionPicker({ sections, value, onChange }) {
  const [q, setQ] = useState('');
  const core = sections.filter(s => s.core && s.section.toLowerCase().includes(q.toLowerCase()));
  const toggle = s => onChange(value.includes(s) ? value.filter(x => x !== s) : [...value, s]);
  return (
    <div className="mt-3">
      <div className="flex items-center gap-2 mb-2">
        <input className="input !h-9 !w-40" placeholder="Filter (e.g. B1)" value={q} onChange={e => setQ(e.target.value)} />
        {value.length > 0 && <button className="btn-ghost !h-9 text-xs" onClick={() => onChange([])}><X className="h-3.5 w-3.5" />Clear {value.length}</button>}
      </div>
      <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
        {core.map(s => <button key={s.section} onClick={() => toggle(s.section)} className={clsx('chip !h-8 !px-3 border transition', value.includes(s.section) ? 'bg-primary text-white border-primary' : 'border-line text-ink-2 hover:border-primary/40')}>{value.includes(s.section) && <Check className="h-3 w-3" />}{s.section}</button>)}
      </div>
    </div>
  );
}

function nextFriday(now) {
  let k = dateKey(now);
  for (let i = 0; i < 7; i++) { if (weekdayOf(k) === 5) return k; k = addDays(k, 1); }
  return k;
}

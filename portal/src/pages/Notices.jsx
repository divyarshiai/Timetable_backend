import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { Newspaper, GraduationCap, PartyPopper, BookOpen, CalendarHeart, Building2, Megaphone, Pin, Users, Send, AlertTriangle, CalendarDays } from 'lucide-react';
import { get } from '../lib/api';
import { useApp, useNow } from '../context/AppContext';
import { relTime, fmtDay } from '../lib/time';
import { EmptyState, PageBanner, Segmented, Skeleton, spring } from '../components/ui';

export const CATEGORY = {
  exam: { label: 'Exams', icon: GraduationCap, grad: 'from-rose-500 to-orange-400' },
  event: { label: 'Events', icon: PartyPopper, grad: 'from-fuchsia-500 to-violet-500' },
  academic: { label: 'Academic', icon: BookOpen, grad: 'from-indigo-500 to-sky-500' },
  holiday: { label: 'Holidays', icon: CalendarHeart, grad: 'from-amber-400 to-pink-500' },
  facility: { label: 'Campus', icon: Building2, grad: 'from-emerald-500 to-teal-500' },
  general: { label: 'General', icon: Megaphone, grad: 'from-slate-500 to-slate-700' }
};

export function audienceLabel(a = {}) {
  switch (a.type) {
    case 'scheme': return `Scheme ${a.scheme}`;
    case 'sections': return (a.sections || []).join(', ');
    case 'teachers': return 'Faculty';
    case 'course': return a.courseCode;
    default: return 'Everyone';
  }
}

export default function Notices() {
  const { user } = useApp();
  const now = useNow(30000);
  const [cat, setCat] = useState('all');
  const { data, isLoading } = useQuery({ queryKey: ['broadcasts', 'board'], queryFn: () => get('/broadcasts?limit=50') });
  const list = data || [];
  const shown = useMemo(() => list.filter(a => cat === 'all' || (a.category || 'general') === cat), [list, cat]);
  const featured = shown.find(a => a.pinned) || shown[0];
  const rest = shown.filter(a => a !== featured);
  const weekAgo = now - 7 * 86400000;
  const counts = Object.fromEntries(Object.keys(CATEGORY).map(k => [k, list.filter(a => (a.category || 'general') === k).length]));
  const tabs = [{ value: 'all', label: 'All', count: list.length }, ...Object.entries(CATEGORY).filter(([k]) => counts[k]).map(([k, c]) => ({ value: k, label: c.label }))];

  return (
    <div>
      <PageBanner icon={Newspaper} eyebrow="Notice board" title="Notices & announcements"
        subtitle={user?.role === 'admin' ? 'Everything the office has published, and how many people it reached.' : 'Exams, events, holidays and campus updates from the KIIT timetable office.'}
        actions={user?.role === 'admin' ? <Link to="/broadcast" className="btn-banner"><Send className="h-4 w-4" />New broadcast</Link> : null}
        stats={[
          { icon: Newspaper, label: 'Notices', value: list.length },
          { icon: AlertTriangle, label: 'Important', value: list.filter(a => a.severity !== 'info').length },
          { icon: CalendarDays, label: 'This week', value: list.filter(a => new Date(a.createdAt).getTime() > weekAgo).length },
          { icon: PartyPopper, label: 'Events', value: counts.event || 0 }
        ]} />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <Segmented id="notice-cat" options={tabs} value={cat} onChange={setCat} />
        <span className="text-xs text-ink-3">{shown.length} {shown.length === 1 ? 'notice' : 'notices'}</span>
      </div>

      {isLoading ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-56 !rounded-2xl" />)}</div>
      ) : !shown.length ? (
        <div className="card !rounded-2xl"><EmptyState icon={Newspaper} title="No notices here" body="New announcements from the timetable office will appear on this board." /></div>
      ) : (
        <>
          {featured && <Featured a={featured} now={now} admin={user?.role === 'admin'} />}
          <motion.div layout className="grid gap-5 md:grid-cols-2 xl:grid-cols-3 mt-5">
            <AnimatePresence mode="popLayout">
              {rest.map((a, i) => <NoticeCard key={a.id} a={a} now={now} i={i} admin={user?.role === 'admin'} />)}
            </AnimatePresence>
          </motion.div>
        </>
      )}
    </div>
  );
}

function SeverityChip({ s }) {
  if (s === 'info') return null;
  return <span className={clsx('chip !h-5', s === 'critical' ? 'bg-cancelled text-white' : 'bg-rescheduled/15 text-rescheduled')}>{s === 'critical' ? 'Urgent' : 'Important'}</span>;
}

function Featured({ a, now, admin }) {
  const c = CATEGORY[a.category] || CATEGORY.general;
  return (
    <motion.article layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle}
      className="card !rounded-2xl overflow-hidden grid md:grid-cols-[280px_1fr]">
      <div className={clsx('relative bg-gradient-to-br text-white p-6 flex flex-col justify-between min-h-[180px]', c.grad)}>
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(#fff 1px, transparent 1px)', backgroundSize: '16px 16px' }} />
        <div className="relative flex items-center gap-2 text-xs font-bold uppercase tracking-wider"><c.icon className="h-4 w-4" />{c.label}</div>
        <c.icon className="relative h-20 w-20 opacity-90 animate-float" strokeWidth={1.4} />
        <div className="relative text-xs text-white/85">{fmtDay(a.createdAt)}</div>
      </div>
      <div className="p-6">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          {a.pinned && <span className="chip !h-5 bg-primary/10 text-primary"><Pin className="h-3 w-3" />Pinned</span>}
          <SeverityChip s={a.severity} />
          <span className="chip !h-5 bg-surface-2 text-ink-2"><Users className="h-3 w-3" />{audienceLabel(a.audience)}</span>
        </div>
        <h2 className="text-xl sm:text-2xl font-extrabold leading-snug">{a.title}</h2>
        {a.body && <p className="text-sm text-ink-2 mt-2 leading-relaxed">{a.body}</p>}
        <div className="mt-4 flex items-center gap-3 text-xs text-ink-3">
          <span>{a.by?.name} · {relTime(a.createdAt, now)}</span>
          {admin && <span className="inline-flex items-center gap-1"><Send className="h-3 w-3" />{(a.recipientCount || 0).toLocaleString('en-IN')} reached</span>}
        </div>
      </div>
    </motion.article>
  );
}

function NoticeCard({ a, now, i, admin }) {
  const c = CATEGORY[a.category] || CATEGORY.general;
  return (
    <motion.article layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0, transition: { ...spring.gentle, delay: i * 0.04 } }} exit={{ opacity: 0, scale: 0.96 }}
      whileHover={{ y: -4 }} className="card !rounded-2xl overflow-hidden flex flex-col hover:shadow-lift transition-shadow">
      <div className={clsx('relative h-24 bg-gradient-to-br text-white px-4 py-3 flex items-start justify-between overflow-hidden', c.grad)}>
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(#fff 1px, transparent 1px)', backgroundSize: '14px 14px' }} />
        <span className="relative inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider"><c.icon className="h-3.5 w-3.5" />{c.label}</span>
        <c.icon className="absolute -right-3 -bottom-4 h-24 w-24 opacity-30" strokeWidth={1.2} />
      </div>
      <div className="p-4 flex-1 flex flex-col">
        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
          <SeverityChip s={a.severity} />
          <span className="chip !h-5 bg-surface-2 text-ink-2"><Users className="h-3 w-3" />{audienceLabel(a.audience)}</span>
        </div>
        <h3 className="font-display font-bold leading-snug">{a.title}</h3>
        {a.body && <p className="text-xs text-ink-2 mt-1.5 line-clamp-3 flex-1">{a.body}</p>}
        <div className="mt-3 pt-3 border-t border-line/70 flex items-center justify-between text-[11px] text-ink-3">
          <span className="truncate">{a.by?.name} · {relTime(a.createdAt, now)}</span>
          {admin && <span className="inline-flex items-center gap-1 shrink-0"><Send className="h-3 w-3" />{(a.recipientCount || 0).toLocaleString('en-IN')}</span>}
        </div>
      </div>
    </motion.article>
  );
}

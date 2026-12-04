import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Radio, DoorOpen, History, Send, Eye, Users, GraduationCap, Presentation, Building2, Activity, ShieldAlert, Cpu, UploadCloud, Megaphone, Clock3, ArrowRight, CheckCircle2, LayoutDashboard } from 'lucide-react';
import { get } from '../../lib/api';
import { useApp, useNow } from '../../context/AppContext';
import { fmtTime, fmtLongDay, relTime } from '../../lib/time';
import { STATUS, TONE, courseHue } from '../../lib/status';
import { AnimatedNumber, CourseBadge, EmptyState, LiveDot, PageBanner, Skeleton, spring, stagger, Avatar } from '../../components/ui';
import { greeting } from '../Today';

export default function Command() {
  const { on } = useApp();
  const now = useNow(1000);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['admin', 'dashboard'], queryFn: () => get('/me/dashboard'), refetchInterval: 20000 });
  const [feed, setFeed] = useState([]);
  const [presence, setPresence] = useState(null);

  useEffect(() => { if (data?.activity) setFeed(data.activity); }, [data?.activity]);
  useEffect(() => { if (data?.presence) setPresence(p => p || data.presence); }, [data?.presence]);
  useEffect(() => {
    const offs = [
      on('activity', a => setFeed(f => [a, ...f.filter(x => x.id !== a.id)].slice(0, 30))),
      on('presence', p => setPresence(p)),
      on('receipts:update', () => qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] }))
    ];
    return () => offs.forEach(f => f());
  }, [on, qc]);

  if (isLoading || !data) return <div className="space-y-5"><Skeleton className="h-60 !rounded-hero" /><div className="grid grid-cols-4 gap-4">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-32 !rounded-2xl" />)}</div><Skeleton className="h-96 !rounded-2xl" /></div>;
  const t = data.today;
  const seenPct = data.notifications.delivered ? Math.round((data.notifications.seen / data.notifications.delivered) * 100) : 0;
  const pres = presence || data.presence;

  return (
    <div>
      <PageBanner icon={LayoutDashboard} eyebrow={`${fmtLongDay(now)} · Command centre`}
        title={<>{greeting(now)}, Timetable Office</>}
        subtitle={`${t.classes} classes today across ${data.counts.sections} sections · ${data.counts.students.toLocaleString('en-IN')} students · ${data.counts.teachers} faculty`}
        actions={<><Link to="/upload" className="btn-banner-ghost"><UploadCloud className="h-4 w-4" />Upload timetable</Link><Link to="/broadcast" className="btn-banner"><Megaphone className="h-4 w-4" />Broadcast</Link></>}
        stats={[
          { icon: Building2, label: 'Sections', value: data.counts.sections },
          { icon: GraduationCap, label: 'Students', value: data.counts.students },
          { icon: Presentation, label: 'Faculty', value: data.counts.teachers },
          { icon: DoorOpen, label: 'Rooms', value: t.roomsTotal }
        ]} />

      <motion.div className="grid grid-cols-2 xl:grid-cols-4 gap-4" variants={stagger.container} initial="hidden" animate="show">
        <Tile icon={Radio} grad="from-emerald-500 to-teal-500" label="Classes running now" value={t.liveNow} sub={`${t.completed} done · ${t.upcoming} to go`} live={t.liveNow > 0} />
        <Tile icon={DoorOpen} grad="from-sky-500 to-indigo-500" label="Rooms in use" value={t.roomsInUse} suffix={` / ${t.roomsTotal}`} sub={<Meter pct={t.roomsTotal ? (t.roomsInUse / t.roomsTotal) * 100 : 0} />} />
        <Tile icon={History} grad="from-amber-500 to-rose-500" label="Changes today" value={t.changes} sub={<StatusMini counts={t.statusCounts} />} />
        <Tile icon={Send} grad="from-primary to-violet" label="Alerts delivered" value={data.notifications.delivered} sub={<span className="inline-flex items-center gap-1 text-live font-semibold"><Eye className="h-3.5 w-3.5" />{seenPct}% seen</span>} />
      </motion.div>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px] mt-5">
        <div className="space-y-5 min-w-0">
          <LiveNow list={data.liveClasses} upcoming={data.upcomingClasses} now={now} />
          <section className="card !rounded-2xl p-5">
            <div className="flex items-center justify-between mb-2">
              <div><h2 className="font-display font-bold text-lg">This week</h2><p className="text-xs text-ink-3">Classes per day, and how many were changed</p></div>
              <div className="flex gap-3 text-xs text-ink-3"><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />Classes</span><span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-rescheduled" />Changes</span></div>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.byDay} barGap={4} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: 'rgb(var(--ink-3))', fontSize: 12 }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: 'rgb(var(--ink-3))', fontSize: 11 }} />
                  <Tooltip cursor={{ fill: 'rgb(var(--primary) / 0.06)' }} contentStyle={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--line))', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="classes" name="Classes" radius={[8, 8, 0, 0]} maxBarSize={40} animationDuration={900}>
                    {data.byDay.map(d => <Cell key={d.date} fill={d.date === t.date ? 'url(#barGrad)' : 'rgb(var(--primary) / 0.35)'} />)}
                  </Bar>
                  <Bar dataKey="changes" name="Changes" radius={[8, 8, 0, 0]} maxBarSize={18} fill="rgb(var(--rescheduled))" animationDuration={900} />
                  <defs><linearGradient id="barGrad" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#7C3AED" /><stop offset="100%" stopColor="#4F46E5" /></linearGradient></defs>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
          <div className="grid md:grid-cols-2 gap-5">
            <HealthCard health={data.health} counts={data.counts} />
            <SystemCard engine={data.engine} presence={pres} versions={data.versions} now={now} />
          </div>
        </div>
        <ActivityFeed feed={feed} now={now} />
      </div>
    </div>
  );
}

function Tile({ icon: Icon, grad, label, value, suffix, sub, live }) {
  return (
    <motion.div variants={stagger.item} className="card !rounded-2xl p-5 relative overflow-hidden">
      <div className={`absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gradient-to-br ${grad} opacity-[0.12] blur-xl`} />
      <div className="flex items-center justify-between">
        <div className={`h-10 w-10 rounded-xl bg-gradient-to-br ${grad} grid place-items-center shadow-sm`}><Icon className="h-5 w-5 text-white" /></div>
        {live && <span className="chip bg-live/10 text-live"><LiveDot className="!h-2 !w-2" />Live</span>}
      </div>
      <div className="mt-4 font-display text-[34px] font-extrabold leading-none"><AnimatedNumber value={value} />{suffix && <span className="text-lg text-ink-3 font-bold">{suffix}</span>}</div>
      <div className="text-xs font-semibold text-ink-2 mt-1.5">{label}</div>
      <div className="text-xs text-ink-3 mt-2">{sub}</div>
    </motion.div>
  );
}

function Meter({ pct }) {
  return <span className="block h-1.5 rounded-full bg-line overflow-hidden"><motion.span className="block h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 1 }} /></span>;
}

function StatusMini({ counts }) {
  const keys = ['cancelled', 'rescheduled', 'room_changed', 'late', 'extra'].filter(k => counts?.[k]);
  if (!keys.length) return <span className="inline-flex items-center gap-1 text-live"><CheckCircle2 className="h-3.5 w-3.5" />Running as planned</span>;
  return <span className="flex flex-wrap gap-1">{keys.map(k => { const s = STATUS[k]; const tn = TONE[s.color]; return <span key={k} className={`chip !h-5 ${tn.soft} ${tn.text}`}>{counts[k]} {s.label.toLowerCase()}</span>; })}</span>;
}

function LiveNow({ list, upcoming, now }) {
  const showing = list.length ? list : upcoming;
  return (
    <section className="card !rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between px-5 h-14 border-b border-line">
        <div className="flex items-center gap-2">{list.length ? <LiveDot /> : <Clock3 className="h-4 w-4 text-primary" />}<h2 className="font-display font-bold">{list.length ? `Live now · ${list.length} classes` : 'Starting next'}</h2></div>
        <Link to="/explorer" className="text-xs font-semibold text-primary inline-flex items-center gap-1">Explorer <ArrowRight className="h-3.5 w-3.5" /></Link>
      </div>
      {showing.length ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-px bg-line/60">
          <AnimatePresence initial={false}>
            {showing.slice(0, 9).map(o => {
              const s = new Date(o.effectiveStartsAt || o.startsAt).getTime();
              const e = new Date(o.endsAt).getTime();
              const pct = list.length ? Math.min(100, Math.max(0, ((now - s) / (e - s)) * 100)) : 0;
              const st = o.status !== 'scheduled' ? STATUS[o.status] : null;
              return (
                <motion.div key={o.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="bg-surface p-3.5 flex gap-3">
                  <CourseBadge code={o.courseCode} size={38} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5"><span className="font-semibold text-sm truncate">{o.courseCode}</span><span className="text-xs text-ink-3">· {o.section}</span>{st && <st.icon className={`h-3.5 w-3.5 ${TONE[st.color].text}`} />}</div>
                    <div className="text-xs text-ink-2 truncate">{o.room || 'TBA'} · {fmtTime(o.startsAt)}</div>
                    {list.length > 0 && <div className="mt-1.5 h-1 rounded-full bg-live/15 overflow-hidden"><div className="h-full bg-live rounded-full" style={{ width: `${pct}%` }} /></div>}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      ) : <EmptyState icon={Clock3} title="No classes right now" body="Nothing scheduled at this time." />}
    </section>
  );
}

const KIND_ICON = { change: History, broadcast: Megaphone, publish: UploadCloud };

function ActivityFeed({ feed, now }) {
  return (
    <section className="card !rounded-2xl overflow-hidden xl:sticky xl:top-20 self-start">
      <div className="flex items-center gap-2 px-5 h-14 border-b border-line"><Activity className="h-4 w-4 text-primary" /><h2 className="font-display font-bold">Live activity</h2><LiveDot className="ml-auto" /></div>
      <div className="max-h-[calc(100vh-180px)] overflow-y-auto">
        <AnimatePresence initial={false}>
          {feed.length ? feed.map(a => <FeedItem key={a.id} a={a} now={now} />) : <EmptyState icon={Activity} title="Waiting for activity" body="Teacher changes, broadcasts and uploads stream in here live." />}
        </AnimatePresence>
      </div>
    </section>
  );
}

function FeedItem({ a, now }) {
  const st = a.kind === 'change' ? (STATUS[a.type === 'restored' ? 'scheduled' : a.type] || STATUS.scheduled) : null;
  const tone = st ? TONE[a.type === 'restored' ? 'live' : st.color] : TONE.violet;
  const Icon = st ? (a.type === 'restored' ? CheckCircle2 : st.icon) : (KIND_ICON[a.kind] || Activity);
  const title = a.kind === 'broadcast' ? a.title
    : a.kind === 'publish' ? (a.title || 'Timetable published')
    : `${a.courseCode} · ${a.section} ${a.type === 'restored' ? 'back to normal' : st.label.toLowerCase()}`;
  const detail = a.kind === 'change' && a.type === 'room_changed' ? `${a.room || 'TBA'} → ${a.newRoom}`
    : a.kind === 'change' && a.type === 'rescheduled' && a.newStartsAt ? `→ ${fmtTime(a.newStartsAt)}`
    : a.reason || (a.cancelled ? `${a.cancelled} classes cancelled` : '');
  return (
    <motion.div layout initial={{ opacity: 0, y: -16, backgroundColor: 'rgb(var(--primary) / 0.08)' }} animate={{ opacity: 1, y: 0, backgroundColor: 'rgb(var(--primary) / 0)' }} transition={{ ...spring.gentle, backgroundColor: { duration: 2 } }}
      className="flex gap-3 px-5 py-3 border-b border-line/60">
      <div className={clsx('h-9 w-9 rounded-xl grid place-items-center shrink-0', tone.soft)}><Icon className={clsx('h-4 w-4', tone.text)} /></div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold leading-snug">{title}</div>
        {detail && <div className="text-xs text-ink-2 truncate">{detail}</div>}
        <div className="text-[11px] text-ink-3 mt-0.5 flex items-center gap-1.5">{a.by?.name && <><Avatar name={a.by.name} size={16} />{a.by.name} ·</>} {a.audience ? `${a.audience} alerted · ` : ''}{relTime(a.at, now)}</div>
      </div>
    </motion.div>
  );
}

function HealthCard({ health, counts }) {
  const n = health?.unassignedCount || 0;
  return (
    <section className="card !rounded-2xl p-5">
      <div className="flex items-center gap-2 mb-3"><ShieldAlert className={clsx('h-4 w-4', n ? 'text-rescheduled' : 'text-live')} /><h3 className="font-display font-bold">Data health</h3></div>
      <div className="grid grid-cols-3 gap-2 text-center mb-3">
        {[['Classes', counts.classes], ['Sections', counts.sections], ['Rooms', counts.rooms]].map(([l, v]) => <div key={l} className="rounded-xl bg-surface-2 py-2.5"><div className="font-display font-extrabold text-lg"><AnimatedNumber value={v} /></div><div className="text-[11px] text-ink-3">{l}</div></div>)}
      </div>
      {n ? (
        <div className="rounded-xl bg-rescheduled/10 p-3 text-xs">
          <div className="font-semibold text-rescheduled">{n} class group{n > 1 ? 's' : ''} without a teacher</div>
          <div className="text-ink-2 mt-1">{health.unassigned.slice(0, 4).map(u => `${u.courseCode} · ${u.section}`).join(', ')}{n > 4 ? '…' : ''}</div>
          <div className="text-ink-3 mt-1">Reminders still go to students; faculty alerts need an assignment.</div>
        </div>
      ) : <div className="rounded-xl bg-live/10 p-3 text-xs text-live font-semibold">Every class has a teacher assigned.</div>}
    </section>
  );
}

function SystemCard({ engine, presence, versions, now }) {
  return (
    <section className="card !rounded-2xl p-5">
      <div className="flex items-center gap-2 mb-3"><Cpu className="h-4 w-4 text-primary" /><h3 className="font-display font-bold">System</h3></div>
      <div className="space-y-2.5 text-sm">
        <Row label="Reminder engine">{engine?.running ? <span className="chip bg-live/10 text-live"><LiveDot className="!h-2 !w-2" />Running</span> : <span className="chip bg-cancelled/10 text-cancelled">Stopped</span>}</Row>
        <Row label="Lead times">Students {engine?.leads?.[0]?.minutes} min · Faculty {engine?.leads?.[1]?.minutes} min</Row>
        <Row label="Reminders sent">{engine?.sentTotal ?? 0} this session</Row>
        <Row label="Connected now">
          <span className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1" title="Students"><GraduationCap className="h-3.5 w-3.5 text-live" /><AnimatedNumber value={presence?.student || 0} /></span>
            <span className="inline-flex items-center gap-1" title="Faculty"><Presentation className="h-3.5 w-3.5 text-room" /><AnimatedNumber value={presence?.teacher || 0} /></span>
            <span className="inline-flex items-center gap-1" title="Office"><Building2 className="h-3.5 w-3.5 text-primary" /><AnimatedNumber value={presence?.admin || 0} /></span>
          </span>
        </Row>
        <Row label="Published">{versions?.length ? [...new Map(versions.map(v => [v.scheme, v])).values()].map(v => <span key={v.scheme} className="chip bg-kiit/10 text-kiit ml-1">Scheme {v.scheme} · {relTime(v.publishedAt, now)}</span>) : <span className="text-ink-3">Seeded baseline</span>}</Row>
      </div>
    </section>
  );
}

function Row({ label, children }) {
  return <div className="flex items-center justify-between gap-3"><span className="text-ink-3 text-xs">{label}</span><span className="font-medium text-xs text-right">{children}</span></div>;
}

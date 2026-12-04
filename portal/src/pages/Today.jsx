import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { MapPin, User2, Users, CalendarDays, Bell, Megaphone, Sparkles, Coffee, PartyPopper, ArrowRight, Timer, BookOpen, CalendarCheck, History, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import { get } from '../lib/api';
import { useApp, useNow } from '../context/AppContext';
import { fmtTime, fmtDay, fmtLongDay, relTime, partsIST } from '../lib/time';
import { OFF, courseHue, displayStatus } from '../lib/status';
import { CountdownRing } from '../components/CountdownRing';
import { DayTimeline, ClassDrawer, RoomText, timeRange } from '../components/ClassViews';
import { CourseBadge, EmptyState, PageBanner, Skeleton, StatusChip, spring } from '../components/ui';
import { NotifRow } from '../components/Shell';

export function greeting(now) {
  const h = partsIST(now).h;
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Today({ HeroActions, DrawerActions, extraSide }) {
  const { user } = useApp();
  const now = useNow(1000);
  const [open, setOpen] = useState(null);
  const { data, isLoading } = useQuery({ queryKey: ['dashboard'], queryFn: () => get('/me/dashboard'), refetchInterval: 60000 });
  const first = (user?.name || '').replace(/^(Dr|Prof)\.\s*/, '').split(' ')[0];
  const role = user?.role;

  if (isLoading || !data) return <TodaySkeleton />;
  const next = data.nextClass;
  const openOcc = open ? (data.today.find(o => o.id === open.id) || open) : null;

  return (
    <div>
      <PageBanner icon={Sun} eyebrow={fmtLongDay(now)}
        title={<>{greeting(now)}, {first} 👋</>}
        subtitle={data.stats.remainingToday > 0
          ? `You have ${data.stats.remainingToday} more ${data.stats.remainingToday === 1 ? 'class' : 'classes'} today${role === 'teacher' ? ` · ${data.studentsReached} students across ${data.sectionsTaught?.length} sections` : ''}.`
          : data.stats.classesToday > 0 ? 'All done for today. Nice work!' : 'No classes today.'}
        actions={<><Link to="/week" className="btn-banner-ghost"><CalendarDays className="h-4 w-4" />My week</Link><Link to="/notices" className="btn-banner"><Megaphone className="h-4 w-4" />Notice board</Link></>}
        stats={statItems(data.stats, role)} />

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5 min-w-0">
          {next ? <NextHero occ={next} after={data.afterNext} later={data.today.filter(o => o.id !== next.id && o.phase === 'upcoming')} now={now} role={role} onOpen={setOpen} Actions={HeroActions} />
            : <NoMoreHero first={data.firstUpcomingDay} now={now} onOpen={setOpen} />}

          <section className="card !rounded-2xl p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-display font-bold text-lg">Today's timeline</h2>
                <p className="text-xs text-ink-3">{fmtDay(now)} · tap a class for details</p>
              </div>
              <Link to="/week" className="btn-ghost !h-9 text-xs">Week view <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
            {data.today.length ? <DayTimeline items={data.today} now={now} onOpen={setOpen} role={role} />
              : <EmptyState icon={Coffee} title="No classes today" body="Enjoy the day off. We'll remind you before your next class." />}
          </section>
        </div>

        <aside className="space-y-5 min-w-0">
          {extraSide}
          <AlertsCard items={data.notifications} unread={data.unreadCount} now={now} />
          <AnnouncementsCard items={data.announcements} now={now} />
        </aside>
      </div>

      <ClassDrawer occ={openOcc} onClose={() => setOpen(null)}>
        {DrawerActions && openOcc && <DrawerActions occ={openOcc} onDone={() => setOpen(null)} />}
      </ClassDrawer>
    </div>
  );
}

function NextHero({ occ, after, later = [], now, role, onOpen, Actions }) {
  const [solid, soft] = courseHue(occ.courseCode);
  const off = OFF.has(occ.status);
  const live = occ.phase === 'live' && !off;
  return (
    <motion.section layout className={clsx('relative overflow-hidden rounded-hero p-5 sm:p-7 border shadow-card', live ? 'border-live/40' : 'border-line/70')}
      style={{ background: `linear-gradient(135deg, rgb(var(--surface)) 40%, ${soft} 140%)` }} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle}>
      <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full blur-3xl opacity-30" style={{ background: live ? '#10B981' : solid }} />
      <div className="absolute right-0 bottom-0 h-40 w-72 opacity-[0.07]" style={{ backgroundImage: `radial-gradient(${solid} 1.5px, transparent 1.5px)`, backgroundSize: '14px 14px' }} />
      <div className="relative flex flex-col sm:flex-row gap-6 sm:items-center">
        <CountdownRing startsAt={occ.effectiveStartsAt || occ.startsAt} endsAt={occ.endsAt} now={now} off={off} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="label">{live ? 'Happening now' : off ? 'Next on your schedule' : 'Up next'}</span>
            <StatusChip occ={occ} />
          </div>
          <button className="text-left" onClick={() => onOpen(occ)}>
            <h2 className={clsx('mt-1.5 text-2xl sm:text-[32px] leading-tight font-extrabold hover:text-primary transition-colors', off && 'line-through decoration-cancelled/50')}>{occ.courseName}</h2>
          </button>
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <HeroPill icon={Timer}>{timeRange(occ)}</HeroPill>
            <HeroPill icon={MapPin} accent={occ.status === 'room_changed'}><RoomText occ={occ} noIcon /></HeroPill>
            {role === 'student' ? occ.teachers?.[0] && <HeroPill icon={User2}>{occ.teachers[0].name}</HeroPill> : <HeroPill icon={Users}>Section {occ.section}</HeroPill>}
          </div>
          {occ.override?.reason && <div className="mt-3 text-sm text-ink-2">“{occ.override.reason}” <span className="text-ink-3">· {occ.override.by?.name}</span></div>}
          {Actions && <div className="mt-5"><Actions occ={occ} /></div>}
          {!Actions && after && (
            <div className="mt-5 flex items-center gap-2 text-xs text-ink-3">
              <span>Then</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 h-7 text-ink-2 font-medium"><CourseBadge code={after.courseCode} size={18} className="!rounded-md" />{after.courseCode} · {fmtTime(after.startsAt)} · {after.room || 'TBA'}</span>
            </div>
          )}
        </div>
        <div className="hidden lg:block w-64 shrink-0 self-stretch border-l border-line/70 pl-5">
          <div className="label mb-2">Later today</div>
          {later.length ? (
            <div className="space-y-1.5">
              {later.slice(0, 4).map(o => {
                const s = displayStatus(o);
                return (
                  <button key={o.id} onClick={() => onOpen(o)} className="w-full flex items-center gap-2.5 rounded-xl p-2 text-left hover:bg-surface-2/80 transition">
                    <CourseBadge code={o.courseCode} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className={clsx('block text-sm font-semibold truncate', OFF.has(o.status) && 'line-through text-ink-3')}>{o.courseName || o.courseCode}{role !== 'student' ? ` · ${o.section}` : ''}</span>
                      <span className="flex items-center gap-1.5 text-[11px] text-ink-3 min-w-0"><span className="truncate">{fmtTime(o.effectiveStartsAt || o.startsAt)} · {o.status === 'room_changed' ? o.override?.next?.room || o.room : o.room || 'TBA'}</span>
                        {o.status !== 'scheduled' && <StatusChip occ={o} className="!h-4 !px-1.5 !text-[9px] shrink-0" />}</span>
                    </span>
                  </button>
                );
              })}
              {later.length > 4 && <div className="text-[11px] text-ink-3 px-2">+{later.length - 4} more in the timeline</div>}
            </div>
          ) : (
            <div className="rounded-xl bg-surface-2/70 p-4 text-center">
              <Coffee className="h-6 w-6 text-primary mx-auto mb-1.5" />
              <div className="text-sm font-semibold">Last class of the day</div>
              <div className="text-[11px] text-ink-3">Nothing else after this one.</div>
            </div>
          )}
        </div>
      </div>
    </motion.section>
  );
}

function HeroPill({ icon: Icon, children, accent }) {
  return <span className={clsx('inline-flex items-center gap-1.5 rounded-xl px-3 h-9 border font-medium', accent ? 'bg-room/10 border-room/30 text-room' : 'bg-surface/80 border-line text-ink-2')}><Icon className="h-4 w-4 shrink-0" />{children}</span>;
}

function NoMoreHero({ first, now, onOpen }) {
  return (
    <motion.section className="relative overflow-hidden rounded-hero p-6 sm:p-8 border border-line/70 shadow-card bg-gradient-to-br from-surface to-primary/10" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
      <div className="absolute -right-10 -top-10 h-56 w-56 rounded-full bg-violet/20 blur-3xl" />
      <div className="relative flex items-center gap-5">
        <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-primary to-violet grid place-items-center shadow-lift animate-float"><PartyPopper className="h-8 w-8 text-white" /></div>
        <div>
          <div className="label">You're free</div>
          <h2 className="text-2xl font-extrabold mt-1">No more classes today</h2>
          {first && <button onClick={() => onOpen(first)} className="text-sm text-ink-2 mt-1 hover:text-primary">Next: <b>{first.courseCode}</b> on {fmtDay(first.startsAt)} at {fmtTime(first.startsAt)} · {first.room || 'TBA'} →</button>}
        </div>
      </div>
    </motion.section>
  );
}

export function statItems(stats, role) {
  return [
    { icon: CalendarCheck, label: 'Classes today', value: stats.classesToday },
    { icon: Timer, label: 'Still to go', value: stats.remainingToday },
    { icon: BookOpen, label: 'This week', value: stats.classesThisWeek },
    { icon: History, label: role === 'teacher' ? 'Changes in your classes' : 'Changes this week', value: stats.changesThisWeek }
  ];
}

function AlertsCard({ items, unread, now }) {
  return (
    <section className="card !rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between px-4 h-14 border-b border-line">
        <div className="flex items-center gap-2"><Bell className="h-4 w-4 text-primary" /><h3 className="font-display font-bold">Latest alerts</h3>{unread > 0 && <span className="chip bg-cancelled text-white !h-5">{unread} new</span>}</div>
        <Link to="/alerts" className="text-xs font-semibold text-primary">See all</Link>
      </div>
      <AnimatePresence initial={false}>
        {items?.length ? items.slice(0, 5).map(n => <NotifRow key={n.id} n={n} now={now} compact />)
          : <EmptyState icon={Sparkles} title="All quiet" body="Class changes and reminders will appear here instantly." />}
      </AnimatePresence>
    </section>
  );
}

function AnnouncementsCard({ items, now }) {
  if (!items?.length) return null;
  return (
    <section className="card !rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between px-4 h-14 border-b border-line"><div className="flex items-center gap-2"><Megaphone className="h-4 w-4 text-violet" /><h3 className="font-display font-bold">Notice board</h3></div><Link to="/notices" className="text-xs font-semibold text-primary">See all</Link></div>
      <div className="divide-y divide-line/60">
        {items.slice(0, 3).map(a => (
          <div key={a.id} className="p-4">
            <div className="flex items-center gap-2 mb-1">
              {a.severity !== 'info' && <span className={clsx('chip !h-5', a.severity === 'critical' ? 'bg-cancelled text-white' : 'bg-rescheduled/15 text-rescheduled')}>{a.severity === 'critical' ? 'Urgent' : 'Important'}</span>}
              <span className="text-[11px] text-ink-3">{a.by?.name} · {relTime(a.createdAt, now)}</span>
            </div>
            <div className="font-semibold text-sm">{a.title}</div>
            {a.body && <div className="text-xs text-ink-2 mt-1 line-clamp-3">{a.body}</div>}
          </div>
        ))}
      </div>
    </section>
  );
}

function TodaySkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-60 !rounded-hero" />
      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5"><Skeleton className="h-56 !rounded-hero" /><div className="grid grid-cols-4 gap-3">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-20 !rounded-2xl" />)}</div><Skeleton className="h-80 !rounded-2xl" /></div>
        <div className="space-y-5"><Skeleton className="h-72 !rounded-2xl" /><Skeleton className="h-48 !rounded-2xl" /></div>
      </div>
    </div>
  );
}

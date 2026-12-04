import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { MapPin, Clock, Users, ArrowRight, X, StickyNote, CalendarClock, User2 } from 'lucide-react';
import { fmtTime, fmtDay, fmtLongDay, minutesOfDay } from '../lib/time';
import { displayStatus, OFF, TONE, courseHue } from '../lib/status';
import { CourseBadge, StatusChip, Flash, spring, Avatar, useEscape } from './ui';

export function RoomText({ occ, className, noIcon }) {
  const moved = occ.originalRoom && occ.originalRoom !== occ.room;
  return (
    <span className={clsx('inline-flex items-center gap-1', className)}>
      {!noIcon && <MapPin className="h-3.5 w-3.5 shrink-0" />}
      {moved && <span className="line-through opacity-60">{occ.originalRoom}</span>}
      {moved && <ArrowRight className="h-3 w-3" />}
      <Flash value={occ.room}><span className={clsx(moved && 'font-bold text-room')}>{occ.room || 'Room TBA'}</span></Flash>
    </span>
  );
}

export function timeRange(o) {
  return `${fmtTime(o.effectiveStartsAt || o.startsAt)} – ${fmtTime(o.endsAt)}`;
}

/** One row of the day timeline */
export function TimelineItem({ occ, now, onOpen, role }) {
  const s = new Date(occ.effectiveStartsAt || occ.startsAt).getTime();
  const e = new Date(occ.endsAt).getTime();
  const live = occ.phase === 'live' && !OFF.has(occ.status);
  const done = occ.phase === 'completed';
  const off = OFF.has(occ.status);
  const [solid] = courseHue(occ.courseCode);
  const pct = live ? Math.min(100, Math.max(0, ((now - s) / (e - s)) * 100)) : 0;

  return (
    <motion.button layout layoutId={`occ-${occ.id}`} onClick={() => onOpen?.(occ)} transition={spring.gentle}
      className={clsx('group relative w-full text-left flex gap-3 sm:gap-4 items-stretch', done && 'opacity-60')}>
      <div className="w-16 sm:w-20 shrink-0 text-right pt-3">
        <div className={clsx('text-sm font-bold tabular-nums', live ? 'text-live' : 'text-ink')}>{fmtTime(occ.effectiveStartsAt || occ.startsAt)}</div>
        <div className="text-[11px] text-ink-3 tabular-nums">{fmtTime(occ.endsAt)}</div>
      </div>
      <div className="relative flex flex-col items-center">
        <div className={clsx('mt-4 h-3 w-3 rounded-full ring-4 z-10', live ? 'bg-live ring-live/20' : off ? 'bg-cancelled ring-cancelled/15' : done ? 'bg-done ring-done/15' : 'bg-surface ring-primary/15 border-2 border-primary')} />
        <div className="flex-1 w-px bg-line" />
      </div>
      <div className={clsx('flex-1 min-w-0 mb-3 card !rounded-2xl p-3.5 sm:p-4 transition-all group-hover:shadow-lift group-hover:-translate-y-0.5 overflow-hidden relative',
        live && 'ring-2 ring-live/40 !border-live/40', off && 'hatched')}>
        <div className="absolute left-0 top-0 bottom-0 w-1" style={{ background: off ? 'rgb(var(--cancelled))' : solid }} />
        <div className="flex items-start gap-3">
          <CourseBadge code={occ.courseCode} size={42} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <div className={clsx('font-display font-bold text-[15px] text-ink truncate', off && 'line-through decoration-cancelled/60')}>{occ.courseName || occ.courseCode}</div>
              <StatusChip occ={occ} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2 mt-1">
              <RoomText occ={occ} />
              {role === 'teacher' || role === 'admin' ? <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />Section {occ.section}</span>
                : occ.teachers?.[0] && <span className="inline-flex items-center gap-1"><User2 className="h-3.5 w-3.5" />{occ.teachers[0].name}</span>}
              {occ.status === 'moved_away' && occ.movedTo && <span className="inline-flex items-center gap-1 text-rescheduled font-semibold"><CalendarClock className="h-3.5 w-3.5" />Now {fmtDay(occ.movedTo.startsAt)}, {fmtTime(occ.movedTo.startsAt)}</span>}
            </div>
            {occ.override?.reason && <div className="mt-2 text-xs text-ink-2 bg-surface-2 rounded-lg px-2.5 py-1.5 inline-flex items-center gap-1.5"><StickyNote className="h-3.5 w-3.5 text-ink-3" />{occ.override.reason}</div>}
          </div>
        </div>
        {live && (
          <div className="mt-3 h-1.5 rounded-full bg-live/15 overflow-hidden">
            <motion.div className="h-full rounded-full bg-gradient-to-r from-live to-teal-400" initial={false} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} />
          </div>
        )}
      </div>
    </motion.button>
  );
}

export function NowLine({ now }) {
  return (
    <motion.div layout className="relative flex items-center gap-3 sm:gap-4 my-1 -mt-1 mb-2" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="w-16 sm:w-20 text-right"><span className="chip bg-cancelled text-white !h-5 tabular-nums">{fmtTime(now)}</span></div>
      <div className="relative w-3 flex justify-center"><span className="h-2.5 w-2.5 rounded-full bg-cancelled ring-4 ring-cancelled/20" /></div>
      <div className="flex-1 h-[2px] bg-gradient-to-r from-cancelled to-cancelled/0 rounded-full" />
    </motion.div>
  );
}

/** Day timeline with the "now" line placed between classes */
export function DayTimeline({ items, now, onOpen, role }) {
  const sorted = [...items].sort((a, b) => new Date(a.effectiveStartsAt || a.startsAt) - new Date(b.effectiveStartsAt || b.startsAt));
  const out = [];
  let placed = false;
  for (const o of sorted) {
    const s = new Date(o.effectiveStartsAt || o.startsAt).getTime();
    if (!placed && now < s) { out.push(<NowLine key="now" now={now} />); placed = true; }
    out.push(<TimelineItem key={o.id} occ={o} now={now} onOpen={onOpen} role={role} />);
    if (!placed && o.phase === 'live') placed = true; // live card shows its own progress
  }
  const lastEnd = sorted.length ? new Date(sorted[sorted.length - 1].endsAt).getTime() : 0;
  if (!placed && now >= lastEnd && sorted.length) out.push(<NowLine key="now" now={now} />);
  return <div className="relative">{out}</div>;
}

/** Slide-over with a class's details */
export function ClassDrawer({ occ, onClose, children }) {
  useEscape(!!occ, onClose);
  return (
    <AnimatePresence>
      {occ && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-ink/25 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside className="fixed z-50 right-0 top-0 bottom-0 w-full sm:w-[440px] bg-surface shadow-2xl flex flex-col"
            initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={spring.drawer}>
            <DrawerBody occ={occ} onClose={onClose}>{children}</DrawerBody>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function DrawerBody({ occ, onClose, children }) {
  const [solid, soft, text] = courseHue(occ.courseCode);
  const st = displayStatus(occ);
  const tone = TONE[st.color] || TONE.scheduled;
  return (
    <>
      <div className="relative p-6 pb-5 overflow-hidden" style={{ background: `linear-gradient(135deg, ${soft}, transparent)` }}>
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full blur-3xl opacity-40" style={{ background: solid }} />
        <button onClick={onClose} className="absolute right-4 top-4 btn-ghost !h-9 !px-2"><X className="h-5 w-5" /></button>
        <CourseBadge code={occ.courseCode} size={56} />
        <div className="mt-4 label" style={{ color: text }}>{occ.courseCode} · Section {occ.section}</div>
        <h2 className="text-2xl font-extrabold mt-1">{occ.courseName}</h2>
        <div className="mt-3"><StatusChip occ={occ} size="lg" /></div>
      </div>
      <div className="flex-1 overflow-y-auto p-6 pt-2 space-y-4">
        <InfoRow icon={Clock} label="When">
          <div className="font-semibold">{fmtLongDay(occ.effectiveStartsAt || occ.startsAt)}</div>
          <div className="text-sm text-ink-2">{timeRange(occ)}{occ.status === 'late' && occ.override?.lateMinutes ? ` (starts ${occ.override.lateMinutes} min late)` : ''}</div>
          {occ.movedTo && <div className="text-sm text-rescheduled font-semibold mt-1">Moved to {fmtDay(occ.movedTo.startsAt)}, {fmtTime(occ.movedTo.startsAt)}{occ.movedTo.room ? ` · ${occ.movedTo.room}` : ''}</div>}
          {occ.movedFrom && <div className="text-sm text-ink-3 mt-1">Originally {fmtDay(occ.movedFrom.startsAt)}, {fmtTime(occ.movedFrom.startsAt)}</div>}
        </InfoRow>
        <InfoRow icon={MapPin} label="Room"><RoomText occ={occ} className="font-semibold" /></InfoRow>
        {occ.teachers?.length > 0 && (
          <InfoRow icon={User2} label="Faculty">
            {occ.teachers.map(t => <div key={t.id} className="flex items-center gap-2 mt-1"><Avatar name={t.name} size={28} /><div><div className="text-sm font-semibold">{t.name}</div><div className="text-xs text-ink-3">{t.designation}</div></div></div>)}
          </InfoRow>
        )}
        {occ.override && (
          <div className={clsx('rounded-2xl p-4 border', tone.soft, 'border-line')}>
            <div className={clsx('text-xs font-bold uppercase tracking-wider', tone.text)}>{st.label}</div>
            {occ.override.reason && <div className="text-sm mt-1">“{occ.override.reason}”</div>}
            {occ.override.by && <div className="text-xs text-ink-3 mt-1">by {occ.override.by.name}</div>}
          </div>
        )}
        {occ.note && <InfoRow icon={StickyNote} label="Note"><div className="text-sm">{occ.note}</div></InfoRow>}
        {children}
      </div>
    </>
  );
}

function InfoRow({ icon: Icon, label, children }) {
  return (
    <div className="flex gap-3">
      <div className="h-9 w-9 rounded-xl bg-surface-2 grid place-items-center shrink-0"><Icon className="h-4 w-4 text-ink-2" /></div>
      <div className="min-w-0"><div className="label mb-0.5">{label}</div>{children}</div>
    </div>
  );
}

/* ---------------- Week grid ---------------- */
const DAY_START = 8 * 60;
const DAY_END = 18 * 60;
const HOUR_PX = 64;

export function WeekGrid({ days, items, now, onOpen, role, todayKey }) {
  const byDay = new Map(days.map(d => [d.key, []]));
  for (const o of items) {
    const k = o.date;
    if (byDay.has(k)) byDay.get(k).push(o);
  }
  const hours = [];
  for (let m = DAY_START; m < DAY_END; m += 60) hours.push(m);
  const nowMin = minutesOfDay(now);
  const height = ((DAY_END - DAY_START) / 60) * HOUR_PX;

  return (
    <div className="card !rounded-2xl overflow-hidden">
      <div className="overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="grid border-b border-line bg-surface-2/50" style={{ gridTemplateColumns: `64px repeat(${days.length}, 1fr)` }}>
            <div />
            {days.map(d => (
              <div key={d.key} className={clsx('px-3 py-3 border-l border-line', d.key === todayKey && 'bg-primary/[0.06]')}>
                <div className={clsx('text-[11px] font-bold uppercase tracking-wider', d.key === todayKey ? 'text-primary' : 'text-ink-3')}>{d.weekday}</div>
                <div className="flex items-baseline gap-2">
                  <span className={clsx('font-display text-xl font-extrabold', d.key === todayKey && 'text-primary')}>{d.dayNum}</span>
                  {d.key === todayKey && <span className="chip !h-5 bg-primary text-white">Today</span>}
                  <span className="text-[11px] text-ink-3 ml-auto">{(() => { const n = (byDay.get(d.key) || []).filter(o => !OFF.has(o.status)).length; return `${n} ${n === 1 ? 'class' : 'classes'}`; })()}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="grid relative" style={{ gridTemplateColumns: `64px repeat(${days.length}, 1fr)`, height }}>
            <div className="relative">
              {hours.map(m => (
                <div key={m} className="absolute right-2 -translate-y-1/2 text-[11px] text-ink-3 tabular-nums" style={{ top: ((m - DAY_START) / 60) * HOUR_PX }}>
                  {m === DAY_START ? '' : `${((m / 60 + 11) % 12) + 1} ${m >= 720 ? 'PM' : 'AM'}`}
                </div>
              ))}
            </div>
            {days.map(d => (
              <div key={d.key} className={clsx('relative border-l border-line', d.key === todayKey && 'bg-primary/[0.03]')}>
                {hours.map(m => <div key={m} className="absolute left-0 right-0 border-t border-line/60" style={{ top: ((m - DAY_START) / 60) * HOUR_PX }} />)}
                <Columns items={byDay.get(d.key) || []} onOpen={onOpen} role={role} />
                {d.key === todayKey && nowMin > DAY_START && nowMin < DAY_END && (
                  <div className="absolute left-0 right-0 z-20 pointer-events-none" style={{ top: ((nowMin - DAY_START) / 60) * HOUR_PX }}>
                    <div className="relative h-[2px] bg-cancelled"><span className="absolute -left-1.5 -top-[5px] h-3 w-3 rounded-full bg-cancelled ring-4 ring-cancelled/20" /></div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Lay out overlapping classes side by side */
function Columns({ items, onOpen, role }) {
  const sorted = [...items].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const lanes = [];
  const placed = sorted.map(o => {
    const s = minutesOfDay(o.effectiveStartsAt || o.startsAt);
    const e = minutesOfDay(o.endsAt);
    let lane = lanes.findIndex(end => end <= s);
    if (lane === -1) { lane = lanes.length; lanes.push(e); } else lanes[lane] = e;
    return { o, s, e, lane };
  });
  const n = Math.max(1, lanes.length);
  return placed.map(({ o, s, e, lane }) => <WeekBlock key={o.id} occ={o} s={s} e={e} lane={lane} lanes={n} onOpen={onOpen} role={role} />);
}

function WeekBlock({ occ, s, e, lane, lanes, onOpen, role }) {
  const [solid, soft, text] = courseHue(occ.courseCode);
  const off = OFF.has(occ.status);
  const extra = occ.status === 'extra';
  const live = occ.phase === 'live' && !off;
  const top = ((Math.max(s, DAY_START) - DAY_START) / 60) * HOUR_PX;
  const h = Math.max(28, ((Math.min(e, DAY_END) - Math.max(s, DAY_START)) / 60) * HOUR_PX - 4);
  const st = displayStatus(occ);
  const Icon = st.icon;
  return (
    <motion.button layout layoutId={`wk-${occ.id}`} onClick={() => onOpen?.(occ)} transition={spring.gentle}
      initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }}
      className={clsx('absolute rounded-xl px-2.5 py-1.5 text-left overflow-hidden hover:z-10 hover:shadow-lift transition-shadow',
        off && 'hatched opacity-75', extra && 'border-2 border-dashed', live && 'ring-2 ring-live shadow-lift', occ.phase === 'completed' && !off && 'opacity-55')}
      style={{ top: top + 2, height: h, left: `calc(${(lane / lanes) * 100}% + 3px)`, width: `calc(${100 / lanes}% - 6px)`, background: off ? 'rgb(var(--surface))' : soft, color: text, borderColor: extra ? solid : undefined, boxShadow: off ? 'inset 0 0 0 1px rgb(var(--cancelled) / 0.4)' : `inset 3px 0 0 ${solid}` }}>
      <div className="flex items-center gap-1">
        <span className={clsx('font-display font-extrabold text-[12px] truncate', off && 'line-through')}>{occ.courseCode}</span>
        {(occ.status !== 'scheduled' || live) && (live ? <span className="h-1.5 w-1.5 rounded-full bg-live animate-pulse" /> : Icon && <Icon className="h-3 w-3 shrink-0" style={{ color: `rgb(var(--${st.color}))` }} />)}
      </div>
      {h > 40 && <div className="text-[10.5px] opacity-80 truncate">{occ.room || 'TBA'}{role !== 'student' ? ` · ${occ.section}` : ''}</div>}
      {h > 56 && <div className="text-[10px] opacity-70 tabular-nums">{fmtTime(occ.effectiveStartsAt || occ.startsAt)}</div>}
    </motion.button>
  );
}

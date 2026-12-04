import { useMemo, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, CalendarDays, CalendarRange, BookOpen, ArrowRightLeft, Clock3, Users } from 'lucide-react';
import { motion } from 'framer-motion';
import { get } from '../lib/api';
import { useApp, useNow } from '../context/AppContext';
import { addDays, dateKey, weekStart, atIST, fmtDay } from '../lib/time';
import { STATUS, TONE } from '../lib/status';
import { WeekGrid, ClassDrawer } from '../components/ClassViews';
import { PageBanner, Skeleton } from '../components/ui';

export function useWeekDays(offset, nowMs) {
  return useMemo(() => {
    const start = addDays(weekStart(dateKey(nowMs)), offset * 7);
    const days = [];
    for (let i = 0; i < 5; i++) {
      const key = addDays(start, i);
      const d = atIST(key, 12);
      days.push({ key, weekday: new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'Asia/Kolkata' }).format(d), dayNum: new Intl.DateTimeFormat('en-IN', { day: 'numeric', timeZone: 'Asia/Kolkata' }).format(d) });
    }
    return { start, end: days[days.length - 1].key, days };
  }, [offset, Math.floor(nowMs / 86400000)]);
}

export default function Week({ DrawerActions, title = 'My week', query = '', banner = true, eyebrow }) {
  const { user } = useApp();
  const now = useNow(30000);
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const { start, end, days } = useWeekDays(offset, now);
  const { data, isLoading } = useQuery({ queryKey: ['occurrences', start, end, query], queryFn: () => get(`/occurrences?from=${start}&to=${end}${query}`), placeholderData: keepPreviousData });
  const items = data || [];
  const changed = items.filter(o => o.status !== 'scheduled').length;
  const openOcc = open ? (items.find(o => o.id === open.id) || open) : null;

  return (
    <div>
      {(() => {
        const live = items.filter(o => o.status !== 'cancelled' && o.status !== 'moved_away');
        const hours = Math.round(live.reduce((h, o) => h + (new Date(o.endsAt) - new Date(o.startsAt)) / 3600000, 0));
        const range = `${fmtDay(atIST(start, 12))} – ${fmtDay(atIST(end, 12))}`;
        const nav = (
          <div className="flex items-center gap-2">
            <button className={banner ? 'btn-banner-ghost !px-2.5' : 'btn-outline !px-2.5'} onClick={() => setOffset(o => o - 1)} aria-label="Previous week"><ChevronLeft className="h-4 w-4" /></button>
            <button className={banner ? 'btn-banner' : 'btn-outline'} onClick={() => setOffset(0)} disabled={offset === 0}><CalendarDays className="h-4 w-4" />This week</button>
            <button className={banner ? 'btn-banner-ghost !px-2.5' : 'btn-outline !px-2.5'} onClick={() => setOffset(o => o + 1)} aria-label="Next week"><ChevronRight className="h-4 w-4" /></button>
          </div>
        );
        if (!banner) return (
          <div className="card !rounded-2xl p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
            <div><div className="label">{range}</div><h2 className="font-display text-xl font-extrabold">{title}</h2><div className="text-xs text-ink-3">{live.length} classes · {hours} hours{changed ? ` · ${changed} with changes` : ''}</div></div>
            {nav}
          </div>
        );
        return (
          <PageBanner icon={CalendarRange} eyebrow={eyebrow || range} title={title}
            subtitle={offset === 0 ? 'This week, with every change applied. Tap a class for details.' : `Week of ${range}`}
            actions={nav}
            stats={[
              { icon: BookOpen, label: 'Classes', value: live.length },
              { icon: Clock3, label: user?.role === 'student' ? 'Class hours' : 'Teaching hours', value: hours },
              { icon: ArrowRightLeft, label: 'With changes', value: changed },
              { icon: Users, label: user?.role === 'student' ? 'Courses' : 'Sections', value: new Set(live.map(o => user?.role === 'student' ? o.courseCode : o.section)).size }
            ]} />
        );
      })()}
      <Legend />
      {isLoading ? <Skeleton className="h-[640px] !rounded-2xl" /> : (
        <motion.div key={start} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25 }}>
          <WeekGrid days={days} items={items} now={now} onOpen={setOpen} role={user?.role} todayKey={dateKey(now)} />
        </motion.div>
      )}
      <ClassDrawer occ={openOcc} onClose={() => setOpen(null)}>
        {DrawerActions && openOcc && <DrawerActions occ={openOcc} onDone={() => setOpen(null)} />}
      </ClassDrawer>
    </div>
  );
}

function Legend() {
  const keys = ['live', 'cancelled', 'rescheduled', 'room_changed', 'late', 'extra'];
  return (
    <div className="flex flex-wrap gap-2 mb-4">
      {keys.map(k => {
        const s = STATUS[k];
        const t = TONE[s.color];
        return <span key={k} className={`chip ${t.soft} ${t.text}`}><s.icon className="h-3 w-3" />{s.label}</span>;
      })}
    </div>
  );
}

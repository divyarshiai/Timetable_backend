import { useMemo, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { motion } from 'framer-motion';
import { get } from '../lib/api';
import { useApp, useNow } from '../context/AppContext';
import { addDays, dateKey, weekStart, atIST, fmtDay } from '../lib/time';
import { STATUS, TONE } from '../lib/status';
import { WeekGrid, ClassDrawer } from '../components/ClassViews';
import { PageHeader, Skeleton } from '../components/ui';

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

export default function Week({ DrawerActions, title = 'My week', query = '' }) {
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
      <PageHeader eyebrow={`${fmtDay(atIST(start, 12))} – ${fmtDay(atIST(end, 12))}`} title={title}
        subtitle={`${items.filter(o => o.status !== 'cancelled' && o.status !== 'moved_away').length} classes${changed ? ` · ${changed} with changes` : ''}`}
        right={
          <div className="flex items-center gap-2">
            <button className="btn-outline !px-2.5" onClick={() => setOffset(o => o - 1)} aria-label="Previous week"><ChevronLeft className="h-4 w-4" /></button>
            <button className="btn-outline" onClick={() => setOffset(0)} disabled={offset === 0}><CalendarDays className="h-4 w-4" />This week</button>
            <button className="btn-outline !px-2.5" onClick={() => setOffset(o => o + 1)} aria-label="Next week"><ChevronRight className="h-4 w-4" /></button>
          </div>
        } />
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

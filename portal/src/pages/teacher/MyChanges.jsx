import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { History, Send, Eye, Sparkles, CalendarDays, CheckCircle2, BarChart3, Lightbulb } from 'lucide-react';
import { get } from '../../lib/api';
import { useNow } from '../../context/AppContext';
import { useUndo, ExtraClassSheet } from '../../components/TeacherActions';
import { STATUS, TONE } from '../../lib/status';
import { ChangeRow } from './TeacherToday';
import { EmptyState, PageBanner, Panel, Segmented, Skeleton } from '../../components/ui';

/** Totals across a list of changes that carry read receipts */
export function summarise(list = []) {
  const notified = list.reduce((n, c) => n + (c.receipts?.notified || 0), 0);
  const seen = list.reduce((n, c) => n + (c.receipts?.seen || 0), 0);
  const byType = {};
  for (const c of list) byType[c.type] = (byType[c.type] || 0) + 1;
  return { notified, seen, pct: notified ? Math.round((seen / notified) * 100) : 0, byType, active: list.filter(c => c.status === 'active').length };
}

export function TypeBreakdown({ byType, total }) {
  return (
    <div className="p-4 space-y-3">
      {Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([type, count]) => {
        const s = STATUS[type] || STATUS.scheduled;
        const t = TONE[s.color];
        return (
          <div key={type} className="flex items-center gap-3">
            <span className={`h-8 w-8 rounded-lg grid place-items-center ${t.soft}`}><s.icon className={`h-4 w-4 ${t.text}`} /></span>
            <div className="flex-1 min-w-0">
              <div className="flex justify-between text-xs font-semibold"><span>{s.label}</span><span className="text-ink-3">{count}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-line overflow-hidden"><div className={`h-full rounded-full ${t.bg}`} style={{ width: `${Math.max(6, (count / Math.max(1, total)) * 100)}%` }} /></div>
            </div>
          </div>
        );
      })}
      {!total && <div className="text-xs text-ink-3">Nothing yet.</div>}
    </div>
  );
}

export function ReachRing({ pct, seen, notified }) {
  const r = 34, c = 2 * Math.PI * r;
  return (
    <div className="p-4 flex items-center gap-4">
      <svg viewBox="0 0 80 80" className="h-24 w-24 -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="rgb(var(--line))" strokeWidth="8" />
        <circle cx="40" cy="40" r={r} fill="none" stroke="rgb(var(--live))" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (c * pct) / 100} style={{ transition: 'stroke-dashoffset 1s' }} />
      </svg>
      <div>
        <div className="font-display text-3xl font-extrabold">{pct}%</div>
        <div className="text-xs text-ink-3">of alerts seen</div>
        <div className="mt-1 text-xs text-ink-2"><b>{seen.toLocaleString('en-IN')}</b> of {notified.toLocaleString('en-IN')} people</div>
      </div>
    </div>
  );
}

export default function MyChanges() {
  const now = useNow(30000);
  const undo = useUndo();
  const [filter, setFilter] = useState('all');
  const [extra, setExtra] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['changes', 'mine'], queryFn: () => get('/changes?receipts=1&limit=100') });
  const list = data || [];
  const sum = summarise(list);
  const shown = list.filter(c => filter === 'all' || (filter === 'upcoming' ? c.status === 'active' && new Date(c.original?.startsAt).getTime() > now : c.status !== 'active' || new Date(c.original?.startsAt).getTime() <= now));

  return (
    <div>
      <PageBanner icon={History} eyebrow="Faculty portal" title="My changes"
        subtitle="Every change you made, who was told, and how many have already seen it."
        actions={<><Link to="/week" className="btn-banner-ghost"><CalendarDays className="h-4 w-4" />My week</Link><button className="btn-banner" onClick={() => setExtra(true)}><Sparkles className="h-4 w-4" />Extra class</button></>}
        stats={[
          { icon: History, label: 'Changes made', value: list.length },
          { icon: CheckCircle2, label: 'Still active', value: sum.active },
          { icon: Send, label: 'Students alerted', value: sum.notified },
          { icon: Eye, label: 'Seen', value: sum.pct, suffix: '%' }
        ]} />
      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          <Segmented id="mychg" className="mb-4" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All', count: list.length }, { value: 'upcoming', label: 'Upcoming' }, { value: 'past', label: 'Past' }]} />
          {isLoading ? <Skeleton className="h-80 !rounded-2xl" /> : (
            <div className="card !rounded-2xl overflow-hidden">
              {shown.length ? shown.map(c => <ChangeRow key={c.id} c={c} now={now} onUndo={id => undo.mutate(id)} />)
                : <EmptyState icon={History} title="No changes here" body="When you change a room, reschedule or cancel a class, it shows up here with who has seen it." />}
            </div>
          )}
        </div>
        <aside className="space-y-5 min-w-0">
          <Panel icon={Eye} title="Read receipts" tone="text-live"><ReachRing {...sum} /></Panel>
          <Panel icon={BarChart3} title="By type"><TypeBreakdown byType={sum.byType} total={list.length} /></Panel>
          <Panel icon={Lightbulb} title="Tips" tone="text-rescheduled">
            <ul className="p-4 space-y-2 text-xs text-ink-2">
              <li>• Open any class in <Link to="/week" className="text-primary font-semibold">My week</Link> to change it.</li>
              <li>• You can undo a change any time before the class starts. Students are told it's back to normal.</li>
              <li>• Reschedule only offers slots where your section and a room are free.</li>
            </ul>
          </Panel>
        </aside>
      </div>
      <ExtraClassSheet open={extra} onClose={() => setExtra(false)} />
    </div>
  );
}


import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { History, Send, Eye, CheckCircle2, BarChart3, Users, Table2 } from 'lucide-react';
import { get } from '../../lib/api';
import { useNow } from '../../context/AppContext';
import { useUndo } from '../../components/TeacherActions';
import { ChangeRow } from '../teacher/TeacherToday';
import { summarise, TypeBreakdown, ReachRing } from '../teacher/MyChanges';
import { Avatar, EmptyState, PageBanner, Panel, Segmented, Skeleton } from '../../components/ui';

export default function ChangesLog() {
  const now = useNow(30000);
  const undo = useUndo();
  const [status, setStatus] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['changes', 'all', status], queryFn: () => get(`/changes?receipts=1&limit=150${status ? `&status=${status}` : ''}`) });
  const list = data || [];
  const sum = summarise(list);
  const byTeacher = {};
  for (const c of list) if (c.by?.name) byTeacher[c.by.name] = (byTeacher[c.by.name] || 0) + 1;
  const top = Object.entries(byTeacher).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const sections = new Set(list.map(c => c.section)).size;

  return (
    <div>
      <PageBanner icon={History} eyebrow="Timetable office" title="Changes log"
        subtitle="Every class change across KIIT, who made it, and how many people have seen the alert."
        actions={<Link to="/explorer" className="btn-banner"><Table2 className="h-4 w-4" />Open explorer</Link>}
        stats={[
          { icon: History, label: 'Changes', value: list.length },
          { icon: Users, label: 'Sections affected', value: sections },
          { icon: Send, label: 'Alerts sent', value: sum.notified },
          { icon: Eye, label: 'Seen', value: sum.pct, suffix: '%' }
        ]} />
      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          <Segmented id="chg" className="mb-4" value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'reverted', label: 'Undone' }, { value: 'superseded', label: 'Replaced' }]} />
          {isLoading ? <Skeleton className="h-96 !rounded-2xl" /> : (
            <div className="card !rounded-2xl overflow-hidden">
              {list.length ? list.map(c => (
                <div key={c.id} className="relative">
                  <ChangeRow c={c} now={now} onUndo={id => undo.mutate(id)} />
                  {c.by && <div className="absolute right-4 top-3 text-[11px] text-ink-3 hidden sm:flex items-center gap-1.5"><Avatar name={c.by.name} size={18} />{c.by.name}</div>}
                </div>
              )) : <EmptyState icon={History} title="No changes" body="Changes made by faculty or the office appear here." />}
            </div>
          )}
        </div>
        <aside className="space-y-5 min-w-0">
          <Panel icon={Eye} title="Read receipts" tone="text-live"><ReachRing {...sum} /></Panel>
          <Panel icon={BarChart3} title="By type"><TypeBreakdown byType={sum.byType} total={list.length} /></Panel>
          <Panel icon={Users} title="Most active faculty">
            <div className="p-2">
              {top.map(([name, n]) => (
                <div key={name} className="flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-surface-2">
                  <Avatar name={name} size={30} />
                  <span className="flex-1 text-sm font-medium truncate">{name}</span>
                  <span className="chip bg-primary/10 text-primary">{n}</span>
                </div>
              ))}
              {!top.length && <div className="text-xs text-ink-3 p-2">Nothing yet.</div>}
            </div>
          </Panel>
          <Panel icon={CheckCircle2} title="Status" tone="text-live">
            <div className="p-4 grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl bg-live/10 p-3"><div className="font-display text-2xl font-extrabold text-live">{sum.active}</div><div className="text-[11px] text-ink-3">Active</div></div>
              <div className="rounded-xl bg-surface-2 p-3"><div className="font-display text-2xl font-extrabold">{list.length - sum.active}</div><div className="text-[11px] text-ink-3">Undone or replaced</div></div>
            </div>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Sparkles, History, Send, Eye, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';
import Today from '../Today';
import { get } from '../../lib/api';
import { useNow } from '../../context/AppContext';
import { ActionBar, ActionSheet, ExtraClassSheet, availableActions, ACTIONS, ReceiptPill, useUndo } from '../../components/TeacherActions';
import { STATUS, TONE } from '../../lib/status';
import { fmtDay, fmtTime, relTime } from '../../lib/time';
import { CourseBadge, EmptyState } from '../../components/ui';

export default function TeacherToday() {
  const [sheet, setSheet] = useState(null);
  const [extra, setExtra] = useState(false);
  const Hero = ({ occ }) => <ActionBar occ={occ} onAction={a => setSheet({ occ, action: a })} />;
  const Drawer = ({ occ, onDone }) => <DrawerActions occ={occ} onAction={a => { onDone(); setSheet({ occ, action: a }); }} />;
  return (
    <>
      <Today HeroActions={Hero} DrawerActions={Drawer} extraSide={<QuickCard onExtra={() => setExtra(true)} />} />
      <ActionSheet occ={sheet?.occ} action={sheet?.action} onClose={() => setSheet(null)} />
      <ExtraClassSheet open={extra} onClose={() => setExtra(false)} />
    </>
  );
}

export function DrawerActions({ occ, onAction }) {
  const now = useNow(5000);
  const undo = useUndo();
  const acts = availableActions(occ, now);
  const active = occ.override?.id && occ.status !== 'scheduled';
  return (
    <div className="pt-2 space-y-3">
      <div className="label">Actions</div>
      {active && (
        <div className="space-y-2">
          <ReceiptPill overrideId={occ.override.id} />
          {new Date(occ.startsAt).getTime() > now && <button className="btn-outline w-full" onClick={() => undo.mutate(occ.override.id)}>Undo this change</button>}
        </div>
      )}
      {acts.length ? (
        <div className="grid grid-cols-2 gap-2">
          {acts.map(a => {
            const A = ACTIONS[a];
            return <button key={a} onClick={() => onAction(a)} className="h-12 rounded-xl border border-line hover:shadow-lift flex items-center gap-2 px-3 text-sm font-semibold transition-shadow"><span className={`h-7 w-7 rounded-lg grid place-items-center ${A.soft}`}><A.icon className={`h-4 w-4 ${A.tone}`} /></span>{A.label}</button>;
          })}
        </div>
      ) : <div className="text-xs text-ink-3">No changes possible for this class now.</div>}
    </div>
  );
}

function QuickCard({ onExtra }) {
  const now = useNow(30000);
  const { data } = useQuery({ queryKey: ['changes', 'mine-recent'], queryFn: () => get('/changes?receipts=1&limit=4') });
  return (
    <section className="card !rounded-2xl overflow-hidden">
      <div className="p-4 bg-gradient-to-br from-extra/10 via-violet/5 to-transparent">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-extra to-violet grid place-items-center shadow-lift"><Sparkles className="h-5 w-5 text-white" /></div>
          <div className="min-w-0 flex-1"><div className="font-display font-bold">Need an extra class?</div><div className="text-xs text-ink-2">We find a time your section is free.</div></div>
          <button className="btn-primary !h-9 !px-3 text-xs" onClick={onExtra}>Add</button>
        </div>
      </div>
      <div className="flex items-center justify-between px-4 h-12 border-t border-line">
        <div className="flex items-center gap-2"><History className="h-4 w-4 text-primary" /><h3 className="font-display font-bold text-sm">Your recent changes</h3></div>
        <Link to="/changes" className="text-xs font-semibold text-primary">All</Link>
      </div>
      {data?.length ? data.map(c => <ChangeRow key={c.id} c={c} now={now} compact />) : <EmptyState title="No changes yet" body="Room changes, reschedules and cancellations you make show up here with live read receipts." />}
    </section>
  );
}

export function ChangeRow({ c, now, compact, onUndo }) {
  const s = STATUS[c.type === 'extra' ? 'extra' : c.type] || STATUS.scheduled;
  const t = TONE[s.color];
  const r = c.receipts;
  const pct = r?.notified ? Math.round((r.seen / r.notified) * 100) : 0;
  const when = c.next?.startsAt || c.original?.startsAt;
  const detail = c.type === 'room_changed' ? `${c.original?.room || 'TBA'} → ${c.next?.room}`
    : c.type === 'rescheduled' ? `→ ${fmtDay(c.next.startsAt)}, ${fmtTime(c.next.startsAt)}`
    : c.type === 'late' ? `${c.lateMinutes} min late` : c.type === 'extra' ? `${fmtDay(c.next.startsAt)}, ${fmtTime(c.next.startsAt)}` : c.reason || '';
  return (
    <motion.div layout className="flex gap-3 px-4 py-3 border-t border-line/60 first:border-0">
      <CourseBadge code={c.courseCode} size={36} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm">{c.courseCode} · {c.section}</span>
          <span className={`chip !h-5 ${t.soft} ${t.text}`}><s.icon className="h-3 w-3" />{s.label}</span>
          {c.status !== 'active' && <span className="chip !h-5 bg-surface-2 text-ink-3 capitalize">{c.status}</span>}
        </div>
        <div className="text-xs text-ink-2 truncate">{fmtDay(c.original?.startsAt || when)}{detail ? ` · ${detail}` : ''}</div>
        {r && (
          <div className="mt-1.5 flex items-center gap-2 text-[11px] text-ink-3">
            <span className="inline-flex items-center gap-1"><Send className="h-3 w-3" />{r.notified}</span>
            <span className="inline-flex items-center gap-1 text-live"><Eye className="h-3 w-3" />{r.seen} seen</span>
            <span className="flex-1 max-w-[120px] h-1 rounded-full bg-line overflow-hidden"><motion.span className="block h-full bg-live" animate={{ width: `${pct}%` }} /></span>
            <span>{relTime(c.createdAt, now)}</span>
          </div>
        )}
      </div>
      {!compact && onUndo && c.status === 'active' && new Date(c.original?.startsAt || when).getTime() > now && <button className="btn-ghost !h-8 text-xs self-center" onClick={() => onUndo(c.id)}>Undo</button>}
    </motion.div>
  );
}

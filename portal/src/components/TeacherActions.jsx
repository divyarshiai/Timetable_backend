import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { toast } from 'sonner';
import confetti from 'canvas-confetti';
import { Timer, DoorOpen, CalendarClock, Ban, Sparkles, X, Users, Loader2, Search, Check, AlertTriangle, RotateCcw, Send, Eye, MapPin } from 'lucide-react';
import { get, post, del } from '../lib/api';
import { useApp } from '../context/AppContext';
import { fmtTime, fmtDay, atIST } from '../lib/time';
import { OFF } from '../lib/status';
import { CourseBadge, spring, AnimatedNumber, useEscape } from './ui';

export const ACTIONS = {
  late: { label: 'Running late', short: 'Late', icon: Timer, tone: 'text-late', bg: 'bg-late', soft: 'bg-late/10' },
  room: { label: 'Change room', short: 'Room', icon: DoorOpen, tone: 'text-room', bg: 'bg-room', soft: 'bg-room/10' },
  reschedule: { label: 'Reschedule', short: 'Move', icon: CalendarClock, tone: 'text-rescheduled', bg: 'bg-rescheduled', soft: 'bg-rescheduled/10' },
  cancel: { label: 'Cancel class', short: 'Cancel', icon: Ban, tone: 'text-cancelled', bg: 'bg-cancelled', soft: 'bg-cancelled/10' }
};

/** Which actions make sense right now for a class */
export function availableActions(occ, now) {
  if (!occ || occ.kind === 'extra' && occ.status === 'cancelled') return [];
  const s = new Date(occ.startsAt).getTime();
  if (OFF.has(occ.status)) return [];
  const list = [];
  if (now < s + 10 * 60000 && occ.kind !== 'extra') list.push('late');
  if (now < s + 10 * 60000) list.push('room');
  if (now < s) list.push('reschedule', 'cancel');
  return list;
}

/** Hero action bar: big friendly buttons */
export function ActionBar({ occ, onAction }) {
  const { clock } = useApp();
  const acts = availableActions(occ, clock.now());
  const qc = useQueryClient();
  const undo = useUndo();
  if (occ.override && occ.override.id && occ.status !== 'scheduled') {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <ReceiptPill overrideId={occ.override.id} />
        <button className="btn-outline !h-10" onClick={() => undo.mutate(occ.override.id)} disabled={undo.isPending}>
          {undo.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}Undo change
        </button>
        {acts.filter(a => a !== 'late').map(a => <ActionButton key={a} a={a} onClick={() => onAction(a)} small />)}
      </div>
    );
  }
  if (!acts.length) return <div className="text-xs text-ink-3">This class has started. Changes are closed.</div>;
  return (
    <div className="flex flex-wrap gap-2">
      {acts.map(a => <ActionButton key={a} a={a} onClick={() => onAction(a)} />)}
    </div>
  );
}

function ActionButton({ a, onClick, small }) {
  const A = ACTIONS[a];
  return (
    <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} transition={spring.snappy} onClick={onClick}
      className={clsx('group flex items-center gap-2 rounded-xl border border-line bg-surface hover:shadow-lift transition-shadow font-semibold text-sm', small ? 'h-10 px-3' : 'h-12 px-3.5')}>
      <span className={clsx('h-7 w-7 rounded-lg grid place-items-center', A.soft)}><A.icon className={clsx('h-4 w-4', A.tone)} /></span>
      <span className="text-ink whitespace-nowrap">{A.label}</span>
    </motion.button>
  );
}

export function ReceiptPill({ overrideId }) {
  const { data } = useQuery({ queryKey: ['changes', 'receipt', overrideId], queryFn: () => get(`/changes?receipts=1&limit=50`).then(l => (l.find(x => x.id === overrideId) || {}).receipts), refetchInterval: 10000 });
  if (!data) return null;
  const pct = data.notified ? Math.round((data.seen / data.notified) * 100) : 0;
  return (
    <div className="inline-flex items-center gap-3 h-10 rounded-xl bg-live/10 text-live px-3 text-sm font-semibold">
      <span className="inline-flex items-center gap-1.5"><Send className="h-4 w-4" /><AnimatedNumber value={data.notified} /> notified</span>
      <span className="h-4 w-px bg-live/30" />
      <span className="inline-flex items-center gap-1.5"><Eye className="h-4 w-4" /><AnimatedNumber value={data.seen} /> seen</span>
      <span className="hidden sm:block w-16 h-1.5 rounded-full bg-live/20 overflow-hidden"><motion.span className="block h-full bg-live" animate={{ width: `${pct}%` }} /></span>
    </div>
  );
}

export function useUndo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: id => del(`/class-overrides/${id}`),
    onSuccess: r => { qc.invalidateQueries(); toast.success('Change undone', { description: `${r.notified?.created ?? 0} people told it's back to normal.` }); },
    onError: e => toast.error(e.message)
  });
}

/* ------------------------------------------------------------------ */

const REASONS = {
  late: ['Stuck in traffic', 'Previous meeting overran', 'Lab setup'],
  room: ['Projector not working', 'AC not working', 'Bigger room needed', 'Lab needed'],
  reschedule: ['Seminar clash', 'Official duty', 'Exam duty', 'Make-up class'],
  cancel: ['Official duty', 'Unwell', 'Exam duty', 'University event']
};

export function ActionSheet({ occ, action, onClose }) {
  useEscape(!!(occ && action), onClose);
  return (
    <AnimatePresence>
      {occ && action && (
        <motion.div className="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-6"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div className="w-full sm:max-w-xl bg-surface rounded-t-[28px] sm:rounded-[24px] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden"
            initial={{ y: 60, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 60, opacity: 0 }} transition={spring.drawer}
            onClick={e => e.stopPropagation()}>
            <SheetBody occ={occ} action={action} onClose={onClose} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function SheetBody({ occ, action, onClose }) {
  const A = ACTIONS[action];
  const qc = useQueryClient();
  const undo = useUndo();
  const [reason, setReason] = useState('');
  const [minutes, setMinutes] = useState(10);
  const [room, setRoom] = useState('');
  const [slot, setSlot] = useState(null);
  const [roomQ, setRoomQ] = useState('');
  const [conflicts, setConflicts] = useState(null);
  const detail = useQuery({ queryKey: ['occurrence', occ.id], queryFn: () => get(`/occurrences/${occ.id}`) });
  const freeRooms = useQuery({ queryKey: ['free-rooms', occ.id], queryFn: () => get(`/occurrences/${occ.id}/free-rooms`), enabled: action === 'room' });
  const freeSlots = useQuery({ queryKey: ['free-slots', occ.id], queryFn: () => get(`/occurrences/${occ.id}/free-slots`), enabled: action === 'reschedule' });
  const students = detail.data?.audience?.students;

  const submit = useMutation({
    mutationFn: (force) => {
      const body = { reason };
      if (action === 'late') body.minutes = minutes;
      if (action === 'room') body.room = room;
      if (action === 'reschedule') Object.assign(body, { date: slot.date, start: slot.start, room: room || undefined, force: !!force });
      return post(`/occurrences/${occ.id}/${action}`, body);
    },
    onSuccess: r => {
      qc.invalidateQueries();
      onClose();
      const n = r.notified?.students ?? r.notified?.created ?? 0;
      const id = r.override?.id;
      if (action !== 'cancel') confetti({ particleCount: 70, spread: 70, startVelocity: 32, origin: { y: 0.75 }, colors: ['#4F46E5', '#7C3AED', '#12A150', '#0EA5E9'], disableForReducedMotion: true });
      toast.success(`${A.label}: done`, {
        description: `${n} students of ${occ.section} were alerted instantly.`,
        duration: 7000,
        action: id ? { label: 'Undo', onClick: () => undo.mutate(id) } : undefined
      });
    },
    onError: e => {
      if (e.status === 409 && e.body?.conflicts) setConflicts(e.body.conflicts);
      else toast.error(e.message);
    }
  });

  const ready = action === 'late' ? !!minutes : action === 'room' ? !!room : action === 'reschedule' ? !!slot : true;

  return (
    <>
      <div className="relative px-5 sm:px-6 pt-5 pb-4 border-b border-line">
        <div className="sm:hidden mx-auto -mt-2 mb-3 h-1.5 w-10 rounded-full bg-line" />
        <button onClick={onClose} className="absolute right-4 top-4 btn-ghost !h-9 !px-2"><X className="h-5 w-5" /></button>
        <div className="flex items-center gap-3">
          <div className={clsx('h-11 w-11 rounded-2xl grid place-items-center', A.soft)}><A.icon className={clsx('h-5 w-5', A.tone)} /></div>
          <div className="min-w-0">
            <h3 className="font-display text-lg font-extrabold">{A.label}</h3>
            <div className="text-xs text-ink-2 truncate">{occ.courseCode} · Section {occ.section} · {fmtDay(occ.startsAt)}, {fmtTime(occ.startsAt)} · {occ.room || 'TBA'}</div>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
        {action === 'late' && (
          <div>
            <div className="label mb-2">How late?</div>
            <div className="grid grid-cols-4 gap-2">
              {[5, 10, 15, 20].map(m => (
                <button key={m} onClick={() => setMinutes(m)} className={clsx('relative h-16 rounded-2xl border font-display font-extrabold text-xl transition', minutes === m ? 'border-late text-late' : 'border-line text-ink hover:border-late/40')}>
                  {minutes === m && <motion.span layoutId="late-pick" className="absolute inset-0 rounded-2xl bg-late/10" transition={spring.snappy} />}
                  <span className="relative">{m}<span className="text-xs font-semibold ml-0.5">min</span></span>
                </button>
              ))}
            </div>
            <p className="text-xs text-ink-3 mt-2">Class will show “starts {fmtTime(new Date(new Date(occ.startsAt).getTime() + minutes * 60000))}”.</p>
          </div>
        )}

        {action === 'room' && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="label">Rooms free at {fmtTime(occ.startsAt)}</div>
              <div className="relative"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-3" /><input value={roomQ} onChange={e => setRoomQ(e.target.value)} placeholder="Find room" className="h-8 w-32 rounded-lg border border-line bg-surface pl-8 pr-2 text-xs outline-none focus:border-primary" /></div>
            </div>
            {freeRooms.isLoading ? <div className="grid grid-cols-4 gap-2">{Array.from({ length: 12 }).map((_, i) => <div key={i} className="skeleton h-11 !rounded-xl" />)}</div> : (
              <RoomPicker rooms={(freeRooms.data || []).filter(r => r.room !== occ.room && r.room.toLowerCase().includes(roomQ.toLowerCase()))} value={room} onChange={setRoom} />
            )}
          </div>
        )}

        {action === 'reschedule' && (
          <div>
            <div className="label mb-1">Free slots in the next 7 days</div>
            <p className="text-xs text-ink-3 mb-3">Only times when section {occ.section}, you, and a room are all free.</p>
            {freeSlots.isLoading ? <div className="space-y-2">{[0, 1, 2].map(i => <div key={i} className="skeleton h-16 !rounded-xl" />)}</div>
              : <SlotPicker slots={(freeSlots.data || []).filter(s => new Date(s.startsAt).getTime() !== new Date(occ.startsAt).getTime())} value={slot} onChange={s => { setSlot(s); setRoom(s.suggestedRooms?.includes(occ.room) ? occ.room : s.suggestedRooms?.[0] || ''); setConflicts(null); }} />}
            {slot && slot.suggestedRooms?.length > 0 && (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-4">
                <div className="label mb-2">Room</div>
                <div className="flex flex-wrap gap-2">
                  {slot.suggestedRooms.slice(0, 10).map(r => (
                    <button key={r} onClick={() => setRoom(r)} className={clsx('h-9 px-3 rounded-xl border text-sm font-semibold transition', room === r ? 'bg-rescheduled/10 border-rescheduled text-rescheduled' : 'border-line hover:border-rescheduled/40')}>{r}{r === occ.room && <span className="ml-1 text-[10px] opacity-70">(same)</span>}</button>
                  ))}
                </div>
              </motion.div>
            )}
            {conflicts && (
              <div className="mt-4 rounded-2xl border border-cancelled/30 bg-cancelled/5 p-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-cancelled"><AlertTriangle className="h-4 w-4" />Clash found</div>
                <ul className="text-xs text-ink-2 mt-1 list-disc pl-5">{conflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul>
                <button className="btn-outline !h-8 text-xs mt-2" onClick={() => submit.mutate(true)}>Move anyway</button>
              </div>
            )}
          </div>
        )}

        {action === 'cancel' && (
          <div className="rounded-2xl bg-cancelled/5 border border-cancelled/20 p-4 text-sm text-ink-2">
            Students will see this class as <b className="text-cancelled">Cancelled</b> right away. You can undo it until the class time.
          </div>
        )}

        <div>
          <div className="label mb-2">Reason <span className="normal-case font-medium tracking-normal">(shown to students)</span></div>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {REASONS[action].map(r => <button key={r} onClick={() => setReason(r)} className={clsx('chip !h-7 !px-3 border transition', reason === r ? 'bg-primary/10 border-primary text-primary' : 'border-line text-ink-2 hover:border-primary/40')}>{r}</button>)}
          </div>
          <input className="input" maxLength={200} placeholder="Or type a short note…" value={reason} onChange={e => setReason(e.target.value)} />
        </div>
      </div>

      <div className="px-5 sm:px-6 py-4 border-t border-line bg-surface-2/50 flex items-center gap-3">
        <div className="flex items-center gap-2 text-sm text-ink-2 min-w-0">
          <span className="h-9 w-9 rounded-xl bg-primary/10 grid place-items-center shrink-0"><Users className="h-4 w-4 text-primary" /></span>
          <span className="leading-tight">{students == null ? 'Counting…' : <><b className="text-ink">{students} students</b> of {occ.section} will be alerted instantly</>}</span>
        </div>
        <button className={clsx('ml-auto shrink-0', action === 'cancel' ? 'btn-danger' : 'btn-primary')} disabled={!ready || submit.isPending} onClick={() => submit.mutate(false)}>
          {submit.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{action === 'cancel' ? 'Cancel & alert' : 'Confirm & alert'}
        </button>
      </div>
    </>
  );
}

function RoomPicker({ rooms, value, onChange }) {
  const groups = useMemo(() => {
    const m = new Map();
    for (const r of rooms) { if (!m.has(r.block)) m.set(r.block, []); m.get(r.block).push(r.room); }
    return [...m.entries()];
  }, [rooms]);
  if (!rooms.length) return <div className="text-sm text-ink-3 py-6 text-center">No free rooms match.</div>;
  return (
    <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
      {groups.map(([block, list]) => (
        <div key={block}>
          <div className="text-[11px] font-semibold text-ink-3 mb-1.5">{block} · {list.length} free</div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            {list.map(r => (
              <button key={r} onClick={() => onChange(r)} className={clsx('relative h-11 rounded-xl border text-sm font-semibold transition', value === r ? 'border-room text-room' : 'border-line hover:border-room/40 text-ink')}>
                {value === r && <motion.span layoutId="room-pick" className="absolute inset-0 rounded-xl bg-room/10" transition={spring.snappy} />}
                <span className="relative inline-flex items-center gap-1">{value === r && <Check className="h-3.5 w-3.5" />}{r}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function SlotPicker({ slots, value, onChange }) {
  const byDate = useMemo(() => {
    const m = new Map();
    for (const s of slots) { if (!m.has(s.date)) m.set(s.date, []); m.get(s.date).push(s); }
    return [...m.entries()];
  }, [slots]);
  if (!slots.length) return <div className="text-sm text-ink-3 py-6 text-center">No common free slot this week.</div>;
  return (
    <div className="space-y-3 max-h-[280px] overflow-y-auto pr-1">
      {byDate.map(([date, list]) => (
        <div key={date}>
          <div className="text-xs font-bold text-ink-2 mb-1.5">{fmtDay(atIST(date, 12))}</div>
          <div className="flex flex-wrap gap-1.5">
            {list.map(s => {
              const on = value && value.date === s.date && value.start === s.start;
              return (
                <button key={s.start} onClick={() => onChange(s)} className={clsx('relative h-12 px-3 rounded-xl border text-left transition', on ? 'border-rescheduled' : 'border-line hover:border-rescheduled/40')}>
                  {on && <motion.span layoutId="slot-pick" className="absolute inset-0 rounded-xl bg-rescheduled/10" transition={spring.snappy} />}
                  <span className="relative block text-sm font-bold tabular-nums">{fmtTime(s.startsAt)}</span>
                  <span className="relative block text-[10px] text-ink-3">{s.roomsFree} rooms free</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function ExtraClassSheet({ open, onClose }) {
  useEscape(open, onClose);
  const qc = useQueryClient();
  const undo = useUndo();
  const me = useQuery({ queryKey: ['me'], queryFn: () => get('/me'), enabled: open });
  const pairs = me.data?.courses || [];
  const [pair, setPair] = useState(null);
  const [slot, setSlot] = useState(null);
  const [room, setRoom] = useState('');
  const [reason, setReason] = useState('Make-up class');
  const p = pair || pairs[0];
  const slots = useQuery({ queryKey: ['extra-slots', p?.courseCode, p?.section], queryFn: () => get(`/extra-classes/free-slots?section=${encodeURIComponent(p.section)}&courseCode=${encodeURIComponent(p.courseCode)}`), enabled: open && !!p });
  const submit = useMutation({
    mutationFn: () => post('/extra-classes', { section: p.section, courseCode: p.courseCode, date: slot.date, start: slot.start, durationMinutes: 60, room, reason }),
    onSuccess: r => {
      qc.invalidateQueries();
      onClose();
      confetti({ particleCount: 90, spread: 80, origin: { y: 0.7 }, colors: ['#D946EF', '#7C3AED', '#4F46E5', '#12A150'], disableForReducedMotion: true });
      toast.success('Extra class added', { description: `${r.notified?.students ?? r.notified?.created ?? 0} students of ${p.section} were alerted.`, action: r.override?.id ? { label: 'Undo', onClick: () => undo.mutate(r.override.id) } : undefined, duration: 7000 });
    },
    onError: e => toast.error(e.message)
  });

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div className="w-full sm:max-w-xl bg-surface rounded-t-[28px] sm:rounded-[24px] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden" initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={spring.drawer} onClick={e => e.stopPropagation()}>
            <div className="relative px-6 pt-5 pb-4 border-b border-line">
              <button onClick={onClose} className="absolute right-4 top-4 btn-ghost !h-9 !px-2"><X className="h-5 w-5" /></button>
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-2xl grid place-items-center bg-extra/10"><Sparkles className="h-5 w-5 text-extra" /></div>
                <div><h3 className="font-display text-lg font-extrabold">Extra class</h3><div className="text-xs text-ink-2">Pick a section, then a time when everyone is free</div></div>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              <div>
                <div className="label mb-2">Course & section</div>
                <div className="flex flex-wrap gap-2">
                  {pairs.map(x => {
                    const on = p && x.courseCode === p.courseCode && x.section === p.section;
                    return <button key={x.courseCode + x.section} onClick={() => { setPair(x); setSlot(null); }} className={clsx('h-11 pl-1.5 pr-3 rounded-xl border flex items-center gap-2 text-sm font-semibold transition', on ? 'border-extra bg-extra/10 text-extra' : 'border-line hover:border-extra/40')}><CourseBadge code={x.courseCode} size={30} className="!rounded-lg" />{x.section}</button>;
                  })}
                </div>
              </div>
              <div>
                <div className="label mb-2">When</div>
                {slots.isLoading ? <div className="skeleton h-24 !rounded-xl" /> : <SlotPicker slots={slots.data || []} value={slot} onChange={s => { setSlot(s); setRoom(s.suggestedRooms?.[0] || ''); }} />}
              </div>
              {slot && (
                <div>
                  <div className="label mb-2">Room</div>
                  <div className="flex flex-wrap gap-2">{slot.suggestedRooms?.slice(0, 10).map(r => <button key={r} onClick={() => setRoom(r)} className={clsx('h-9 px-3 rounded-xl border text-sm font-semibold', room === r ? 'bg-extra/10 border-extra text-extra' : 'border-line')}><MapPin className="inline h-3.5 w-3.5 mr-1" />{r}</button>)}</div>
                </div>
              )}
              <div><div className="label mb-2">Note</div><input className="input" value={reason} onChange={e => setReason(e.target.value)} maxLength={200} /></div>
            </div>
            <div className="px-6 py-4 border-t border-line bg-surface-2/50 flex items-center gap-3">
              <span className="text-sm text-ink-2">Section <b className="text-ink">{p?.section}</b> will be alerted instantly</span>
              <button className="btn-primary ml-auto" disabled={!slot || submit.isPending} onClick={() => submit.mutate()}>{submit.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Add & alert</button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

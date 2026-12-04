import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import clsx from 'clsx';
import { toast } from 'sonner';
import { Clock3, FastForward, Rewind, Play, Pause, RotateCcw, BellRing, Zap, Gauge, CalendarClock, Loader2 } from 'lucide-react';
import { get, post } from '../../lib/api';
import { useApp, useNow } from '../../context/AppContext';
import { fmtTime, fmtLongDay, dateKey, partsIST, atIST } from '../../lib/time';
import { PageHeader, RollingDigits, spring } from '../../components/ui';

export default function DemoControl() {
  const { clock } = useApp();
  const now = useNow(1000);
  const qc = useQueryClient();
  const presets = useQuery({ queryKey: ['demo', 'presets', Math.floor(now / 60000)], queryFn: () => get('/demo/presets') });
  const set = useMutation({
    mutationFn: body => post('/demo/clock', body),
    onSuccess: s => { qc.invalidateQueries(); toast.success(s.mode === 'virtual' ? `Demo clock: ${fmtTime(s.now)}` : 'Back to real time'); },
    onError: e => toast.error(e.message)
  });
  const fire = useMutation({ mutationFn: id => post('/demo/fire-reminder', { occurrenceId: id }), onSuccess: r => toast.success(`Reminder sent to ${r.created} people`), onError: e => toast.error(e.message) });
  const p = partsIST(now);
  const [custom, setCustom] = useState(() => ({ date: dateKey(now), time: `${String(p.h).padStart(2, '0')}:${String(p.min).padStart(2, '0')}` }));
  const virtual = clock.mode === 'virtual';

  return (
    <div className="max-w-5xl">
      <PageHeader icon={Clock3} eyebrow="Presenter tools" title="Demo clock" subtitle="Move time for every open window at once. Reminders, live status and countdowns follow this clock." />
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <section className="relative overflow-hidden rounded-hero p-7 text-white shadow-lift bg-[linear-gradient(135deg,#312E81,#4F46E5,#7C3AED)]">
          <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-fuchsia-400/30 blur-3xl" />
          <div className="relative">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-white/70"><Clock3 className="h-4 w-4" />{virtual ? `Demo time · ${clock.speed}× speed` : 'Real time'}</div>
            <div className="font-display font-extrabold text-6xl sm:text-7xl mt-3 tabular-nums"><RollingDigits text={fmtTime(now).replace(' ', ' ')} /></div>
            <div className="text-white/80 mt-1 text-lg">{fmtLongDay(now)}</div>
            <div className="flex flex-wrap gap-2 mt-6">
              {[-15, -5, 5, 15, 60].map(m => (
                <motion.button key={m} whileTap={{ scale: 0.94 }} onClick={() => set.mutate({ jumpMinutes: m })} className="h-11 px-4 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur font-semibold text-sm inline-flex items-center gap-1.5">
                  {m < 0 ? <Rewind className="h-4 w-4" /> : <FastForward className="h-4 w-4" />}{m > 0 ? '+' : ''}{m >= 60 ? `${m / 60} h` : `${m} min`}
                </motion.button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <span className="text-xs text-white/70 mr-1 inline-flex items-center gap-1"><Gauge className="h-3.5 w-3.5" />Speed</span>
              {[1, 10, 60].map(s => <button key={s} onClick={() => set.mutate({ speed: s })} className={clsx('h-9 px-3 rounded-xl text-sm font-semibold', virtual && clock.speed === s ? 'bg-white text-primary' : 'bg-white/15 hover:bg-white/25')}>{s}×</button>)}
              <button onClick={() => set.mutate({ mode: 'real' })} className="h-9 px-3 rounded-xl text-sm font-semibold bg-white/15 hover:bg-white/25 inline-flex items-center gap-1.5 ml-auto"><RotateCcw className="h-4 w-4" />Real time</button>
            </div>
          </div>
        </section>

        <section className="card !rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-3"><Zap className="h-4 w-4 text-violet" /><h3 className="font-display font-bold">Jump to a moment</h3></div>
          <div className="space-y-2">
            {(presets.data || []).map(pr => (
              <div key={pr.occurrenceId + pr.role} className="flex items-center gap-2 rounded-xl border border-line p-2.5">
                <span className={clsx('h-8 w-8 rounded-lg grid place-items-center', pr.role === 'teacher' ? 'bg-room/10 text-room' : 'bg-live/10 text-live')}><BellRing className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold truncate">{pr.label}</div><div className="text-[11px] text-ink-3">{fmtTime(pr.at)}</div></div>
                <button className="btn-outline !h-8 !px-2.5 text-xs" onClick={() => set.mutate({ at: pr.at })}>Jump</button>
                <button className="btn-ghost !h-8 !px-2.5 text-xs" title="Send this reminder now" onClick={() => fire.mutate(pr.occurrenceId)}>Send now</button>
              </div>
            ))}
            {!presets.data?.length && <div className="text-sm text-ink-3">No upcoming persona classes in the next week.</div>}
          </div>
          <div className="h-px bg-line my-4" />
          <div className="label mb-2">Set exact time</div>
          <div className="flex gap-2">
            <input type="date" className="input !h-10" value={custom.date} onChange={e => setCustom({ ...custom, date: e.target.value })} />
            <input type="time" className="input !h-10" value={custom.time} onChange={e => setCustom({ ...custom, time: e.target.value })} />
            <button className="btn-primary !h-10 shrink-0" onClick={() => { const [h, m] = custom.time.split(':').map(Number); set.mutate({ at: atIST(custom.date, h, m).toISOString() }); }}><CalendarClock className="h-4 w-4" />Set</button>
          </div>
        </section>
      </div>

      <section className="card !rounded-2xl p-5 mt-5">
        <h3 className="font-display font-bold mb-2">Suggested 10-minute script</h3>
        <ol className="text-sm text-ink-2 space-y-1.5 list-decimal pl-5">
          <li>Open three windows: this office view, <b>Dr. Rakesh Panda</b> (faculty), and <b>Aarav Mohapatra</b> (student, phone size).</li>
          <li>Show Aarav's countdown, timeline and week grid.</li>
          <li>Use “Jump” to 30 s before Aarav's reminder: the reminder pops up in his window.</li>
          <li>As Dr. Panda, change the room in two taps: Aarav's window updates instantly and this feed shows it with read receipts.</li>
          <li>Reschedule a class with the free-slot finder, then broadcast “Friday afternoon cancelled” with the cancel window on.</li>
          <li>Upload the revised timetable: validate → diff → publish.</li>
        </ol>
      </section>
    </div>
  );
}

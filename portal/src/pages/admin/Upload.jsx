import { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { toast } from 'sonner';
import confetti from 'canvas-confetti';
import { UploadCloud, FileSpreadsheet, Download, Wand2, CheckCircle2, AlertOctagon, AlertTriangle, ArrowRight, Loader2, Rocket, Users, Layers, ArrowLeftRight, DoorOpen, Plus, Minus, RotateCcw, Sparkles, Send, X } from 'lucide-react';
import { get, post, del, getSession, ApiError } from '../../lib/api';
import { useNow } from '../../context/AppContext';
import { relTime } from '../../lib/time';
import { AnimatedNumber, PageHeader, spring } from '../../components/ui';

const STEPS = ['Scheme', 'Upload', 'Check', 'Changes', 'Publish'];

async function uploadFile(file, scheme) {
  const fd = new FormData();
  fd.append('scheme', scheme);
  fd.append('file', file);
  const res = await fetch('/api/admin/uploads', { method: 'POST', body: fd, headers: { Authorization: `Bearer ${getSession()?.token}` } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new ApiError(res.status, json.message || 'Upload failed', json);
  return json.data;
}

async function download(scheme, demo) {
  const res = await fetch(`/api/admin/timetable/export?scheme=${scheme}${demo ? '&demo=1' : ''}`, { headers: { Authorization: `Bearer ${getSession()?.token}` } });
  if (!res.ok) throw new Error('Download failed');
  const blob = await res.blob();
  return new File([blob], `Scheme-${scheme}-${demo ? 'revised' : 'current'}.xlsx`, { type: blob.type });
}

function saveFile(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export default function Upload() {
  const qc = useQueryClient();
  const [scheme, setScheme] = useState('B');
  const [batch, setBatch] = useState(null);
  const [result, setResult] = useState(null);
  const [parsing, setParsing] = useState(false);
  const step = result ? 4 : batch ? (batch.stats.errors ? 2 : 3) : scheme ? 1 : 0;

  const start = async file => {
    setParsing(true);
    try {
      const [b] = await Promise.all([uploadFile(file, scheme), new Promise(r => setTimeout(r, 1400))]); // let the parse animation breathe
      setBatch(b);
    } catch (e) { toast.error(e.message); } finally { setParsing(false); }
  };
  const fix = useMutation({ mutationFn: ids => post(`/admin/uploads/${batch.id}/fix`, { ids }), onSuccess: b => { setBatch(b); toast.success(`${b.applied} fix${b.applied === 1 ? '' : 'es'} applied`); }, onError: e => toast.error(e.message) });
  const publish = useMutation({
    mutationFn: () => post(`/admin/uploads/${batch.id}/publish`),
    onSuccess: r => {
      setResult(r);
      qc.invalidateQueries();
      const burst = (x, angle) => confetti({ particleCount: 90, angle, spread: 65, origin: { x, y: 0.7 }, colors: ['#12A150', '#16A34A', '#4F46E5', '#7C3AED', '#F59E0B'], disableForReducedMotion: true });
      burst(0.1, 60); burst(0.9, 120); setTimeout(() => burst(0.5, 90), 250);
    },
    onError: e => toast.error(e.message)
  });
  const reset = () => { if (batch && !result) del(`/admin/uploads/${batch.id}`).catch(() => {}); setBatch(null); setResult(null); };

  return (
    <div className="max-w-6xl">
      <PageHeader icon={UploadCloud} eyebrow="Timetable office" title="Upload timetable" subtitle="Upload once. We check it, show exactly what changes, and alert only the people affected." right={batch && <button className="btn-banner-ghost" onClick={reset}><RotateCcw className="h-4 w-4" />Start over</button>} />
      <Stepper step={step} />

      <AnimatePresence mode="wait">
        {result ? <Published key="done" result={result} onAgain={reset} />
          : parsing ? <Parsing key="parse" />
          : batch ? <Review key="review" batch={batch} onFix={ids => fix.mutate(ids)} fixing={fix.isPending} onPublish={() => publish.mutate()} publishing={publish.isPending} />
          : <Choose key="choose" scheme={scheme} setScheme={setScheme} onFile={start} />}
      </AnimatePresence>
      {!batch && !parsing && <History />}
    </div>
  );
}

function Stepper({ step }) {
  return (
    <div className="card !rounded-2xl p-3 mb-5 flex items-center gap-1 overflow-x-auto">
      {STEPS.map((s, i) => (
        <div key={s} className="flex items-center gap-1 shrink-0">
          <div className={clsx('flex items-center gap-2 h-9 px-3 rounded-xl text-sm font-semibold transition-colors', i === step ? 'bg-primary/10 text-primary' : i < step ? 'text-live' : 'text-ink-3')}>
            <span className={clsx('h-6 w-6 rounded-full grid place-items-center text-[11px] font-bold', i < step ? 'bg-live text-white' : i === step ? 'bg-primary text-white' : 'bg-surface-2')}>{i < step ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}</span>{s}
          </div>
          {i < STEPS.length - 1 && <div className={clsx('h-px w-6 sm:w-10', i < step ? 'bg-live' : 'bg-line')} />}
        </div>
      ))}
    </div>
  );
}

function Choose({ scheme, setScheme, onFile }) {
  const input = useRef(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(null);
  const take = f => { if (f && /\.xlsx$/i.test(f.name)) onFile(f); else toast.error('Please choose an .xlsx file'); };
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="space-y-5">
        <div className="card !rounded-2xl p-5">
          <div className="label mb-3">1 · Which scheme?</div>
          <div className="grid grid-cols-2 gap-3">
            {['A', 'B'].map(s => (
              <button key={s} onClick={() => setScheme(s)} className={clsx('relative h-20 rounded-2xl border text-left px-5 transition', scheme === s ? 'border-primary' : 'border-line hover:border-primary/30')}>
                {scheme === s && <motion.span layoutId="scheme-pick" className="absolute inset-0 rounded-2xl bg-primary/[0.07]" transition={spring.snappy} />}
                <span className="relative block font-display text-xl font-extrabold">Scheme {s}</span>
                <span className="relative block text-xs text-ink-3">Sections {s}1 – {s}{s === 'A' ? 30 : 31}</span>
              </button>
            ))}
          </div>
        </div>
        <motion.div onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files[0]); }}
          animate={{ scale: drag ? 1.01 : 1 }} onClick={() => input.current?.click()}
          className={clsx('relative cursor-pointer rounded-hero border-2 border-dashed p-10 text-center transition overflow-hidden', drag ? 'border-primary bg-primary/5' : 'border-line bg-surface hover:border-primary/50')}>
          <input ref={input} type="file" accept=".xlsx" className="hidden" onChange={e => take(e.target.files[0])} />
          <div className="absolute inset-0 opacity-50 pointer-events-none" style={{ background: 'radial-gradient(40rem 12rem at 50% 0%, rgb(var(--primary) / 0.08), transparent)' }} />
          <div className="relative mx-auto h-16 w-16 rounded-2xl bg-gradient-to-br from-primary to-violet grid place-items-center shadow-lift animate-float"><UploadCloud className="h-8 w-8 text-white" /></div>
          <div className="relative mt-4 font-display text-lg font-bold">2 · Drop the Scheme {scheme} Excel file here</div>
          <div className="relative text-sm text-ink-2 mt-1">or click to choose · .xlsx · KIIT timetable sheet or the list format</div>
        </motion.div>
      </div>
      <div className="space-y-3">
        <div className="card !rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-2"><FileSpreadsheet className="h-4 w-4 text-kiit" /><div className="font-display font-bold text-sm">Edit and re-upload</div></div>
          <p className="text-xs text-ink-2 mb-3">Download the live Scheme {scheme} timetable as Excel, make changes, and upload it back.</p>
          <button className="btn-outline w-full" disabled={!!busy} onClick={async () => { setBusy('cur'); try { saveFile(await download(scheme, false)); } catch (e) { toast.error(e.message); } setBusy(null); }}>{busy === 'cur' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Download current</button>
        </div>
        <div className="card !rounded-2xl p-5 bg-gradient-to-br from-violet/10 to-transparent">
          <div className="flex items-center gap-2 mb-2"><Sparkles className="h-4 w-4 text-violet" /><div className="font-display font-bold text-sm">Demo file</div></div>
          <p className="text-xs text-ink-2 mb-3">A revised Scheme {scheme} timetable with 6 real changes and 4 mistakes for the checker to catch.</p>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={!!busy} onClick={async () => { setBusy('demo'); try { onFile(await download(scheme, true)); } catch (e) { toast.error(e.message); } setBusy(null); }}>{busy === 'demo' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}Use it</button>
            <button className="btn-outline !px-3" title="Download demo file" onClick={async () => saveFile(await download(scheme, true))}><Download className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function Parsing() {
  const lines = ['Reading the workbook', 'Finding days, times and sections', 'Matching courses and rooms', 'Checking for clashes', 'Comparing with the live timetable'];
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="card !rounded-hero p-10 flex flex-col items-center text-center">
      <div className="relative h-24 w-24">
        <motion.div className="absolute inset-0 rounded-3xl bg-gradient-to-br from-primary to-violet" animate={{ rotate: [0, 90, 180, 270, 360] }} transition={{ duration: 3, repeat: Infinity, ease: 'linear' }} style={{ borderRadius: '30%' }} />
        <div className="absolute inset-2 rounded-[26%] bg-surface grid place-items-center"><FileSpreadsheet className="h-10 w-10 text-primary" /></div>
      </div>
      <div className="mt-6 space-y-2 w-full max-w-sm text-left">
        {lines.map((l, i) => (
          <motion.div key={l} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.25 }} className="flex items-center gap-2 text-sm">
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.25 + 0.2, ...spring.bouncy }}><CheckCircle2 className="h-4 w-4 text-live" /></motion.span>{l}
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
}

function Review({ batch, onFix, fixing, onPublish, publishing }) {
  const s = batch.stats;
  const errors = batch.issues.filter(i => i.severity === 'error');
  const warnings = batch.issues.filter(i => i.severity === 'warning' && i.code !== 'no_room');
  const noRoom = batch.issues.filter(i => i.code === 'no_room').length;
  const d = batch.diff?.summary;
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Stat label="Classes read" value={s.rows} icon={FileSpreadsheet} />
        <Stat label="Sections" value={s.sections} icon={Layers} />
        <Stat label="Blocking errors" value={s.errors} icon={AlertOctagon} tone={s.errors ? 'text-cancelled' : 'text-live'} />
        <Stat label="Warnings" value={warnings.length} icon={AlertTriangle} tone={warnings.length ? 'text-rescheduled' : 'text-live'} />
        <Stat label="Rows removed" value={s.dropped} icon={Minus} />
      </div>

      {(errors.length > 0 || warnings.length > 0) && (
        <div className="card !rounded-2xl overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 px-5 py-4 border-b border-line">
            <div><div className="font-display font-bold">{errors.length ? `${errors.length} problem${errors.length > 1 ? 's' : ''} must be fixed before publishing` : 'No blocking problems'}</div><div className="text-xs text-ink-3">{batch.filename} · {s.layout === 'list' ? 'list layout' : 'KIIT grid layout'}{noRoom ? ` · ${noRoom} classes have no room (TBA)` : ''}</div></div>
            {s.fixable > 0 && <button className="btn-primary ml-auto" disabled={fixing} onClick={() => onFix('all')}>{fixing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}Fix all {s.fixable}</button>}
          </div>
          <div className="divide-y divide-line/60 max-h-[420px] overflow-y-auto">
            <AnimatePresence initial={false}>
              {[...errors, ...warnings].map(i => (
                <motion.div key={i.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 40, height: 0 }} className="flex items-center gap-3 px-5 py-3">
                  <span className={clsx('h-8 w-8 rounded-lg grid place-items-center shrink-0', i.severity === 'error' ? 'bg-cancelled/10 text-cancelled' : 'bg-rescheduled/10 text-rescheduled')}>{i.severity === 'error' ? <AlertOctagon className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{i.message}</div>
                    <div className="text-xs text-ink-3">Row {i.row} · {i.label}</div>
                  </div>
                  {i.fix && <button className="btn-outline !h-8 !px-3 text-xs shrink-0" disabled={fixing} onClick={() => onFix([i.id])}><Wand2 className="h-3.5 w-3.5" />{i.fix.label}</button>}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}

      {!s.errors && d && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="card !rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex flex-wrap items-center gap-2">
              <div className="font-display font-bold mr-auto">What changes compared with the live timetable</div>
              <DiffChip icon={ArrowLeftRight} n={d.moved} label="moved" cls="bg-rescheduled/10 text-rescheduled" />
              <DiffChip icon={DoorOpen} n={d.changed} label="room/time" cls="bg-room/10 text-room" />
              <DiffChip icon={Plus} n={d.added} label="added" cls="bg-live/10 text-live" />
              <DiffChip icon={Minus} n={d.removed} label="removed" cls="bg-cancelled/10 text-cancelled" />
            </div>
            <div className="divide-y divide-line/60 max-h-[440px] overflow-y-auto">
              {batch.diff.items.length ? batch.diff.items.map((it, k) => <DiffRow key={k} it={it} />) : <div className="p-8 text-center text-sm text-ink-3">No differences: this file matches the live timetable.</div>}
            </div>
          </div>
          <div className="card !rounded-2xl p-5 self-start lg:sticky lg:top-20">
            <div className="label mb-3">Ready to publish</div>
            <div className="rounded-2xl bg-gradient-to-br from-kiit/10 to-primary/10 p-4 mb-4">
              <div className="font-display text-4xl font-extrabold"><AnimatedNumber value={d.students + d.teachers} /></div>
              <div className="text-sm text-ink-2">people will get a personal “your timetable changed” alert</div>
              <div className="flex gap-3 mt-3 text-xs text-ink-2"><span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{d.students} students</span><span>{d.teachers} faculty</span><span>{d.sections} sections</span></div>
            </div>
            <div className="flex flex-wrap gap-1 mb-4">{batch.diff.sections.slice(0, 20).map(x => <span key={x} className="chip bg-surface-2 text-ink-2">{x}</span>)}</div>
            <button className="btn w-full !h-12 text-white bg-gradient-to-r from-kiit to-emerald-500 shadow-lift hover:brightness-110" disabled={publishing || !d.total} onClick={onPublish}>
              {publishing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Rocket className="h-5 w-5" />}Publish Scheme {batch.scheme}
            </button>
            <p className="text-[11px] text-ink-3 mt-2 text-center">Replaces the live Scheme {batch.scheme} timetable in one step. Everyone else is left undisturbed.</p>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}

function Stat({ label, value, icon: Icon, tone = 'text-ink' }) {
  return <div className="card !rounded-2xl p-4"><Icon className={clsx('h-4 w-4 mb-2', tone)} /><div className={clsx('font-display text-2xl font-extrabold', tone)}><AnimatedNumber value={value || 0} /></div><div className="text-[11px] text-ink-3">{label}</div></div>;
}
function DiffChip({ icon: Icon, n, label, cls }) {
  if (!n) return null;
  return <span className={clsx('chip !h-7', cls)}><Icon className="h-3.5 w-3.5" />{n} {label}</span>;
}
function DiffRow({ it }) {
  const a = it.after, b = it.before, v = a || b;
  const tone = { moved: 'text-rescheduled bg-rescheduled/10', changed: 'text-room bg-room/10', added: 'text-live bg-live/10', removed: 'text-cancelled bg-cancelled/10' }[it.kind];
  return (
    <div className="flex items-center gap-3 px-5 py-3 text-sm">
      <span className={clsx('chip !h-6 w-24 justify-center capitalize', tone)}>{it.kind}</span>
      <span className="font-semibold w-16">{v.section}</span>
      <span className="font-medium min-w-0 truncate flex-1">{v.courseCode}</span>
      <span className="text-xs text-ink-2 tabular-nums text-right">
        {b && <span className={clsx(a && 'line-through opacity-60')}>{b.dayName} {b.start} · {b.room || 'TBA'}</span>}
        {a && b && <ArrowRight className="inline h-3 w-3 mx-1.5" />}
        {a && <span className="font-semibold text-ink">{a.dayName} {a.start} · {a.room || 'TBA'}</span>}
      </span>
    </div>
  );
}

function Published({ result, onAgain }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={spring.gentle} className="relative overflow-hidden rounded-hero p-10 text-center text-white shadow-lift bg-[linear-gradient(135deg,#0B7A3B,#12A150,#10B981)]">
      <div className="absolute inset-0 opacity-[0.12]" style={{ backgroundImage: 'radial-gradient(white 1px, transparent 1px)', backgroundSize: '22px 22px' }} />
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.15, ...spring.bouncy }} className="relative mx-auto h-20 w-20 rounded-full bg-white grid place-items-center shadow-xl"><img src="/kiit-logo.png" className="h-14 w-14 object-contain" alt="KIIT" /></motion.div>
      <h2 className="relative font-display text-3xl sm:text-4xl font-extrabold mt-5">Scheme {result.scheme} is live</h2>
      <p className="relative text-white/85 mt-2">{result.summary.total} changes across {result.summary.sections} sections</p>
      <div className="relative mt-6 inline-flex items-center gap-3 rounded-2xl bg-white/15 backdrop-blur px-6 py-4">
        <Send className="h-6 w-6" />
        <div className="text-left"><div className="font-display text-4xl font-extrabold leading-none"><AnimatedNumber value={result.notified} /></div><div className="text-xs text-white/80 mt-1">personal alerts delivered</div></div>
      </div>
      <div className="relative mt-6"><button className="btn bg-white text-kiit hover:bg-white/90" onClick={onAgain}><UploadCloud className="h-4 w-4" />Upload another</button></div>
    </motion.div>
  );
}

function History() {
  const now = useNow(60000);
  const { data } = useQuery({ queryKey: ['admin', 'uploads'], queryFn: () => get('/admin/uploads') });
  if (!data?.length) return null;
  return (
    <div className="card !rounded-2xl overflow-hidden mt-5">
      <div className="px-5 h-12 flex items-center border-b border-line font-display font-bold text-sm">Recent uploads</div>
      {data.map(u => (
        <div key={u.id} className="flex items-center gap-3 px-5 py-3 border-b border-line/60 last:border-0 text-sm">
          <FileSpreadsheet className="h-4 w-4 text-kiit" />
          <span className="font-semibold">Scheme {u.scheme}</span>
          <span className="text-ink-2 truncate flex-1">{u.filename}</span>
          {u.summary && <span className="text-xs text-ink-3">{u.summary.total} changes · {u.notifiedCount ?? 0} alerted</span>}
          <span className={clsx('chip', u.status === 'published' ? 'bg-live/10 text-live' : 'bg-surface-2 text-ink-3')}>{u.status}</span>
          <span className="text-xs text-ink-3 w-20 text-right">{relTime(u.publishedAt || u.createdAt, now)}</span>
        </div>
      ))}
    </div>
  );
}

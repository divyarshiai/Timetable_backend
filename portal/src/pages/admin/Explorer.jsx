import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Users, Presentation, DoorOpen, Search, GraduationCap } from 'lucide-react';
import { get } from '../../lib/api';
import Week from '../Week';
import { Avatar, Segmented, Skeleton } from '../../components/ui';

export default function Explorer() {
  const [params, setParams] = useSearchParams();
  const initial = params.get('teacher') ? 'teacher' : params.get('room') ? 'room' : 'section';
  const [mode, setMode] = useState(initial);
  const [q, setQ] = useState('');
  const selected = params.get(mode) || '';
  const dir = useQuery({ queryKey: ['admin', 'directory'], queryFn: () => get('/admin/directory'), staleTime: 300000 });

  const items = useMemo(() => {
    const d = dir.data;
    if (!d) return [];
    const ql = q.toLowerCase();
    if (mode === 'section') return d.sections.filter(s => s.section.toLowerCase().includes(ql)).map(s => ({ key: s.section, label: s.section, sub: `${s.core ? `Scheme ${s.scheme}` : 'Elective'} · ${s.students} students` }));
    if (mode === 'teacher') return d.teachers.filter(t => t.name.toLowerCase().includes(ql) || (t.department || '').toLowerCase().includes(ql)).map(t => ({ key: t.id, label: t.name, sub: `${t.department || 'Faculty'} · ${[...new Set(t.courses.map(c => c.section))].length} sections`, avatar: true }));
    return d.rooms.filter(r => r.toLowerCase().includes(ql)).map(r => ({ key: r, label: r, sub: 'Room' }));
  }, [dir.data, mode, q]);

  const pick = key => setParams({ [mode]: key });
  const label = mode === 'teacher' ? dir.data?.teachers.find(t => t.id === selected)?.name : selected;
  const query = selected ? (mode === 'section' ? `&section=${encodeURIComponent(selected)}` : mode === 'teacher' ? `&teacherId=${selected}` : `&room=${encodeURIComponent(selected)}`) : '';

  return (
    <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
      <aside className="card !rounded-2xl p-3 lg:sticky lg:top-20 self-start">
        <Segmented id="exp" className="w-full mb-3 [&>button]:flex-1" value={mode} onChange={m => { setMode(m); setQ(''); }} options={[{ value: 'section', label: <><Users className="h-3.5 w-3.5" />Section</> }, { value: 'teacher', label: <><Presentation className="h-3.5 w-3.5" />Faculty</> }, { value: 'room', label: <><DoorOpen className="h-3.5 w-3.5" />Room</> }]} />
        <div className="relative mb-2"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-3" /><input className="input !h-10 !pl-9" placeholder={`Find ${mode}…`} value={q} onChange={e => setQ(e.target.value)} /></div>
        <div className="max-h-[60vh] overflow-y-auto -mx-1 px-1">
          {dir.isLoading ? <Skeleton className="h-64" /> : items.slice(0, 200).map(it => (
            <button key={it.key} onClick={() => pick(it.key)} className={clsx('w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition', selected === it.key ? 'bg-primary/10 text-primary' : 'hover:bg-surface-2')}>
              {it.avatar ? <Avatar name={it.label} size={28} /> : <span className={clsx('h-7 w-7 rounded-lg grid place-items-center text-[10px] font-bold', selected === it.key ? 'bg-primary text-white' : 'bg-surface-2 text-ink-2')}>{mode === 'room' ? <DoorOpen className="h-3.5 w-3.5" /> : it.label.slice(0, 3)}</span>}
              <span className="min-w-0"><span className="block text-sm font-semibold truncate">{it.label}</span><span className="block text-[11px] text-ink-3 truncate">{it.sub}</span></span>
            </button>
          ))}
        </div>
      </aside>
      <div className="min-w-0">
        {selected ? <Week key={mode + selected} title={mode === 'room' ? `Room ${label}` : mode === 'section' ? `Section ${label}` : label || 'Faculty'} query={query} />
          : (
            <div className="card !rounded-2xl h-full min-h-[400px] grid place-items-center text-center p-10">
              <div><GraduationCap className="h-10 w-10 text-primary mx-auto mb-3" /><div className="font-display font-bold text-lg">Explore the live timetable</div><div className="text-sm text-ink-2 mt-1">Pick a section, a faculty member or a room to see their week, with every change applied.</div></div>
            </div>
          )}
      </div>
    </div>
  );
}

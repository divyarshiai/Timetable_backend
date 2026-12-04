import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Users, Presentation, DoorOpen, Search, GraduationCap, Table2, Layers } from 'lucide-react';
import { get } from '../../lib/api';
import Week from '../Week';
import { Avatar, PageBanner, Segmented, Skeleton } from '../../components/ui';

export default function Explorer() {
  const [params, setParams] = useSearchParams();
  const initial = params.get('teacher') ? 'teacher' : params.get('room') ? 'room' : 'section';
  const [mode, setMode] = useState(initial);
  const [q, setQ] = useState('');
  const dir = useQuery({ queryKey: ['admin', 'directory'], queryFn: () => get('/admin/directory'), staleTime: 300000 });
  // Never open on an empty panel: default to a section, the first faculty member or the first room
  const fallback = mode === 'section' ? (dir.data?.sections.some(s => s.section === 'B16') ? 'B16' : dir.data?.sections[0]?.section)
    : mode === 'teacher' ? (dir.data?.teachers.find(t => t.name === 'Dr. Rakesh Panda') || [...(dir.data?.teachers || [])].sort((a, b) => b.courses.length - a.courses.length)[0])?.id : dir.data?.rooms[0];
  const selected = params.get(mode) || fallback || '';

  const items = useMemo(() => {
    const d = dir.data;
    if (!d) return [];
    const ql = q.toLowerCase();
    if (mode === 'section') return d.sections.filter(s => s.section.toLowerCase().includes(ql)).map(s => ({ key: s.section, label: s.section, sub: `${s.core ? `Scheme ${s.scheme}` : 'Elective'} · ${s.students} students` }));
    if (mode === 'teacher') return d.teachers.filter(t => t.name.toLowerCase().includes(ql) || (t.department || '').toLowerCase().includes(ql)).map(t => ({ key: t.id, label: t.name, sub: (() => { const n = new Set(t.courses.map(c => c.section)).size; return `${t.department || 'Faculty'} · ${n} ${n === 1 ? 'section' : 'sections'}`; })(), avatar: true }));
    return d.rooms.filter(r => r.toLowerCase().includes(ql)).map(r => ({ key: r, label: r, sub: 'Room' }));
  }, [dir.data, mode, q]);

  const pick = key => setParams({ [mode]: key });
  const listRef = useRef(null);
  useEffect(() => {
    const box = listRef.current;
    const el = box && [...box.querySelectorAll('[data-key]')].find(b => b.dataset.key === selected);
    if (!el) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop || top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top - box.clientHeight / 2 + el.offsetHeight / 2;
  }, [mode, selected, dir.isLoading]);
  const label = mode === 'teacher' ? dir.data?.teachers.find(t => t.id === selected)?.name : selected;
  const query = selected ? (mode === 'section' ? `&section=${encodeURIComponent(selected)}` : mode === 'teacher' ? `&teacherId=${selected}` : `&room=${encodeURIComponent(selected)}`) : '';

  const d = dir.data;
  return (
    <div>
    <PageBanner icon={Table2} eyebrow="Timetable office" title="Explorer"
      subtitle="See the live week of any section, faculty member or room, with every change applied."
      stats={[
        { icon: Layers, label: 'Sections', value: d?.sections.length || 0 },
        { icon: Presentation, label: 'Faculty', value: d?.teachers.length || 0 },
        { icon: DoorOpen, label: 'Rooms', value: d?.rooms.length || 0 },
        { icon: Users, label: 'Students', value: (d?.sections || []).filter(s => s.core).reduce((n, s) => n + (s.students || 0), 0) }
      ]} />
    <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
      <aside className="card !rounded-2xl p-3 lg:sticky lg:top-20 self-start">
        <Segmented id="exp" className="w-full mb-3 [&>button]:flex-1" value={mode} onChange={m => { setMode(m); setQ(''); }} options={[{ value: 'section', label: <><Users className="h-3.5 w-3.5" />Section</> }, { value: 'teacher', label: <><Presentation className="h-3.5 w-3.5" />Faculty</> }, { value: 'room', label: <><DoorOpen className="h-3.5 w-3.5" />Room</> }]} />
        <div className="relative mb-2"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-3" /><input className="input !h-10 !pl-9" placeholder={`Find ${mode}…`} value={q} onChange={e => setQ(e.target.value)} /></div>
        <div ref={listRef} className="max-h-[60vh] overflow-y-auto -mx-1 px-1">
          {dir.isLoading ? <Skeleton className="h-64" /> : items.slice(0, 200).map(it => (
            <button key={it.key} data-key={it.key} onClick={() => pick(it.key)} className={clsx('w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition', selected === it.key ? 'bg-primary/10 text-primary' : 'hover:bg-surface-2')}>
              {it.avatar ? <Avatar name={it.label} size={28} /> : <span className={clsx('h-7 w-7 rounded-lg grid place-items-center text-[10px] font-bold', selected === it.key ? 'bg-primary text-white' : 'bg-surface-2 text-ink-2')}>{mode === 'room' ? <DoorOpen className="h-3.5 w-3.5" /> : it.label.slice(0, 3)}</span>}
              <span className="min-w-0"><span className="block text-sm font-semibold truncate">{it.label}</span><span className="block text-[11px] text-ink-3 truncate">{it.sub}</span></span>
            </button>
          ))}
        </div>
      </aside>
      <div className="min-w-0">
        {selected ? <Week key={mode + selected} banner={false} title={mode === 'room' ? `Room ${label}` : mode === 'section' ? `Section ${label}` : label || 'Faculty'} query={query} />
          : (
            <div className="card !rounded-2xl h-full min-h-[400px] grid place-items-center text-center p-10">
              <div><GraduationCap className="h-10 w-10 text-primary mx-auto mb-3 animate-float" /><div className="font-display font-bold text-lg">Explore the live timetable</div><div className="text-sm text-ink-2 mt-1">Pick a section, a faculty member or a room to see their week, with every change applied.</div>
                <div className="mt-5 flex flex-wrap justify-center gap-2">{items.slice(0, 8).map(it => <button key={it.key} onClick={() => pick(it.key)} className="chip !h-8 !px-3 bg-primary/10 text-primary hover:bg-primary/15">{it.label}</button>)}</div></div>
            </div>
          )}
      </div>
    </div>
    </div>
  );
}

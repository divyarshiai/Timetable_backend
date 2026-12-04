import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import clsx from 'clsx';
import {
  CalendarDays, Sun, Bell, LayoutDashboard, UploadCloud, Megaphone, Search, History, Clock3, Moon, Presentation,
  LogOut, Wifi, WifiOff, X, Volume2, VolumeX, MonitorSmartphone, Menu, Table2, CheckCheck, Pin, Newspaper, UserRound, ChevronRight
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApp, useNow, toneSoft, toneText } from '../context/AppContext';
import { get, post } from '../lib/api';
import { fmtTime, fmtDay, relTime } from '../lib/time';
import { NOTIF } from '../lib/status';
import { Avatar, LiveDot, spring } from './ui';

const NAV = {
  student: [
    { to: '/today', label: 'Today', icon: Sun },
    { to: '/week', label: 'My week', icon: CalendarDays },
    { to: '/alerts', label: 'Alerts', icon: Bell, badge: true },
    { to: '/notices', label: 'Notices', icon: Newspaper },
    { to: '/profile', label: 'Profile', icon: UserRound }
  ],
  teacher: [
    { to: '/today', label: 'Today', icon: Sun },
    { to: '/week', label: 'My week', icon: CalendarDays },
    { to: '/changes', label: 'My changes', icon: History },
    { to: '/alerts', label: 'Alerts', icon: Bell, badge: true },
    { to: '/notices', label: 'Notices', icon: Newspaper },
    { to: '/profile', label: 'Profile', icon: UserRound }
  ],
  admin: [
    { to: '/command', label: 'Command', icon: LayoutDashboard },
    { to: '/upload', label: 'Upload', icon: UploadCloud },
    { to: '/broadcast', label: 'Broadcast', icon: Megaphone },
    { to: '/notices', label: 'Notices', icon: Newspaper },
    { to: '/explorer', label: 'Explorer', icon: Table2 },
    { to: '/changes', label: 'Changes', icon: History },
    { to: '/demo', label: 'Demo clock', icon: Clock3 },
    { to: '/profile', label: 'Profile', icon: UserRound }
  ]
};

export function useUnread() {
  const { user } = useApp();
  const q = useQuery({ queryKey: ['notifications', 'all'], queryFn: () => get('/me/notifications?limit=40'), enabled: !!user });
  return q;
}

export default function Shell() {
  const { user, banner, setBanner } = useApp();
  const [mobileNav, setMobileNav] = useState(false);
  const loc = useLocation();
  useEffect(() => setMobileNav(false), [loc.pathname]);
  const nav = NAV[user?.role] || [];

  return (
    <div className="min-h-full mesh-bg">
      {/* Rail (desktop) */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 z-30 w-[84px] flex-col items-center py-4 glass border-r">
        <NavLink to="/" className="mb-6 grid place-items-center">
          <img src="/kiit-logo.png" alt="KIIT" className="h-10 w-10 object-contain drop-shadow" />
        </NavLink>
        <RailItems nav={nav} />
        <div className="mt-auto flex flex-col items-center gap-2">
          <UserMenu compact />
        </div>
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileNav && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-ink/30 backdrop-blur-sm md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileNav(false)} />
            <motion.aside className="fixed inset-y-0 left-0 z-50 w-64 bg-surface p-4 md:hidden flex flex-col" initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={spring.drawer}>
              <div className="flex items-center gap-2 mb-6"><img src="/kiit-logo.png" className="h-9 w-9" alt="" /><div className="font-display font-extrabold">Class Alerts</div></div>
              <nav className="flex flex-col gap-1">
                {nav.map(n => (
                  <NavLink key={n.to} to={n.to} className={({ isActive }) => clsx('flex items-center gap-3 h-11 px-3 rounded-xl text-sm font-semibold', isActive ? 'bg-primary/10 text-primary' : 'text-ink-2')}>
                    <n.icon className="h-5 w-5" />{n.label}
                  </NavLink>
                ))}
              </nav>
              <div className="mt-auto"><UserMenu /></div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="md:pl-[84px] min-h-full flex flex-col">
        <TopBar onMenu={() => setMobileNav(true)} />
        <NoticeTicker />
        <AnimatePresence>
          {banner && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="mx-3 sm:mx-6 mt-3 rounded-2xl bg-gradient-to-r from-cancelled to-rose-500 text-white px-4 py-3 flex items-center gap-3 shadow-lift">
                <Megaphone className="h-5 w-5 shrink-0 animate-ring" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm">{banner.title}</div>
                  {banner.body && <div className="text-xs opacity-90 truncate">{banner.body}</div>}
                </div>
                <button className="btn h-8 px-3 bg-white/20 hover:bg-white/30 text-white text-xs" onClick={() => { post(`/me/notifications/${banner.id}/ack`).catch(() => {}); setBanner(null); }}>Got it</button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <main className="flex-1 w-full max-w-[1400px] mx-auto px-3 sm:px-6 py-5 sm:py-7">
          <AnimatePresence mode="wait">
            <motion.div key={loc.pathname} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}>
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

function RailItems({ nav }) {
  const { data } = useUnread();
  const unread = data?.unreadCount || 0;
  return (
    <nav className="flex flex-col gap-1.5 w-full px-2">
      {nav.map(n => (
        <NavLink key={n.to} to={n.to} className="group relative">
          {({ isActive }) => (
            <div className={clsx('relative flex flex-col items-center gap-1 py-2.5 rounded-2xl transition-colors', isActive ? 'text-primary' : 'text-ink-3 hover:text-ink')}>
              {isActive && <motion.div layoutId="rail-active" className="absolute inset-0 rounded-2xl bg-primary/10" transition={spring.snappy} />}
              {isActive && <motion.div layoutId="rail-bar" className="absolute -left-2 top-1/2 -translate-y-1/2 h-7 w-1 rounded-r-full bg-gradient-to-b from-primary to-violet" transition={spring.snappy} />}
              <div className="relative">
                <n.icon className="h-[22px] w-[22px]" strokeWidth={isActive ? 2.4 : 2} />
                {n.badge && unread > 0 && <span className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-cancelled text-white text-[10px] font-bold grid place-items-center ring-2 ring-surface">{unread > 99 ? '99+' : unread}</span>}
              </div>
              <span className="relative text-[10.5px] font-semibold leading-none">{n.label}</span>
            </div>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

/** Scrolling strip of the latest notices, on every page */
function NoticeTicker() {
  const { user } = useApp();
  const nav = useNavigate();
  const { data } = useQuery({ queryKey: ['broadcasts', 'ticker'], queryFn: () => get('/broadcasts?limit=8'), enabled: !!user, refetchInterval: 60000 });
  if (!data?.length) return null;
  const items = [...data, ...data];
  return (
    <div className="mx-3 sm:mx-6 mt-3 flex items-center h-10 rounded-xl bg-surface border border-line/70 shadow-card overflow-hidden">
      <button onClick={() => nav('/notices')} className="shrink-0 h-full flex items-center gap-1.5 px-3 bg-gradient-to-r from-[#12A150] to-emerald-500 text-white text-xs font-bold">
        <Megaphone className="h-3.5 w-3.5" /><span className="hidden sm:inline">Notice board</span>
      </button>
      <div className="relative flex-1 overflow-hidden group">
        <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused]">
          {items.map((a, i) => (
            <button key={i} onClick={() => nav('/notices')} className="flex items-center gap-2 px-5 text-xs text-ink-2 hover:text-primary whitespace-nowrap">
              <span className={clsx('h-1.5 w-1.5 rounded-full', a.severity === 'critical' ? 'bg-cancelled' : a.severity === 'warning' ? 'bg-rescheduled' : 'bg-primary')} />
              <b className="text-ink font-semibold">{a.title}</b><span className="text-ink-3">· {a.by?.name}</span>
            </button>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-surface to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-surface to-transparent" />
      </div>
      <button onClick={() => nav('/notices')} className="shrink-0 h-full px-3 text-xs font-semibold text-primary hover:bg-surface-2 flex items-center">All<ChevronRight className="h-3.5 w-3.5" /></button>
    </div>
  );
}

function TopBar({ onMenu }) {
  const { user, conn, clock } = useApp();
  const now = useNow(1000);
  return (
    <header className="sticky top-0 z-20 h-16 glass border-b flex items-center gap-2 sm:gap-3 px-3 sm:px-6">
      <button className="md:hidden btn-ghost !px-2" onClick={onMenu} aria-label="Menu"><Menu className="h-5 w-5" /></button>
      <img src="/kiit-logo.png" alt="KIIT" className="md:hidden h-8 w-8 object-contain" />
      <div className="flex items-center gap-2 min-w-0">
        <div className="hidden sm:block">
          <div className="font-display font-extrabold text-[15px] leading-tight">KIIT <span className="text-gradient">Class Alerts</span></div>
          <div className="text-[11px] text-ink-3 leading-tight">{user?.role === 'admin' ? 'Timetable office' : user?.role === 'teacher' ? 'Faculty portal' : `Section ${user?.homeSection || ''} · Scheme ${user?.scheme || ''}`}</div>
        </div>
      </div>
      <div className="flex-1" />
      {user?.role === 'admin' && <GlobalSearch />}
      <div className={clsx('hidden sm:flex items-center gap-2 h-9 px-3 rounded-xl border text-xs font-semibold tabular-nums', clock.mode === 'virtual' ? 'border-violet/40 bg-violet/10 text-violet' : 'border-line bg-surface text-ink-2')}
        title={clock.mode === 'virtual' ? 'Demo clock' : 'Live time'}>
        <Clock3 className="h-3.5 w-3.5" />
        <span>{fmtDay(now)} · {fmtTime(now)}</span>
        {clock.mode === 'virtual' && clock.speed > 1 && <span className="chip !h-4 bg-violet text-white">{clock.speed}×</span>}
      </div>
      <div className={clsx('flex items-center gap-1.5 h-9 px-2.5 rounded-xl text-[11px] font-bold', conn === 'live' ? 'text-live' : 'text-rescheduled')} title={conn === 'live' ? 'Real-time connected' : 'Reconnecting…'}>
        {conn === 'live' ? <><LiveDot className="!h-2 !w-2" /><span className="hidden lg:inline">Live</span></> : <><WifiOff className="h-4 w-4" /><span className="hidden lg:inline">Reconnecting</span></>}
      </div>
      <ThemeButtons />
      <BellMenu />
    </header>
  );
}

function ThemeButtons() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [present, setPresent] = useState(() => document.documentElement.classList.contains('present'));
  const toggleDark = e => {
    const next = !dark;
    const apply = () => {
      document.documentElement.classList.toggle('dark', next);
      localStorage.setItem('theme', next ? 'dark' : 'light');
      setDark(next);
    };
    // Circular reveal from the button (View Transitions API where available)
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const x = e.clientX, y = e.clientY;
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const t = document.startViewTransition(apply);
      t.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 550, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::view-transition-new(root)' }));
    } else apply();
  };
  return (
    <>
      <button className="btn-ghost !px-2.5 hidden sm:inline-flex" onClick={() => { document.documentElement.classList.toggle('present'); setPresent(!present); }} title="Presentation mode" aria-pressed={present}>
        <Presentation className={clsx('h-[18px] w-[18px]', present && 'text-primary')} />
      </button>
      <button className="btn-ghost !px-2.5" onClick={toggleDark} title="Toggle dark mode">
        {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
      </button>
    </>
  );
}

function BellMenu() {
  const { bellPulse, clock, prefs, updatePrefs } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data } = useUnread();
  const unread = data?.unreadCount || 0;
  const readAll = useMutation({ mutationFn: () => post('/me/notifications/read-all'), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  useEffect(() => {
    const h = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const now = clock.now();

  return (
    <div className="relative" ref={ref}>
      <button className="btn-ghost !px-2.5 relative" onClick={() => setOpen(o => !o)} aria-label="Notifications">
        <motion.span key={bellPulse} className="inline-flex" animate={bellPulse ? { rotate: [0, 16, -14, 10, -8, 4, 0] } : {}} transition={{ duration: 0.9 }} style={{ transformOrigin: '50% 10%' }}>
          <Bell className="h-[19px] w-[19px]" />
        </motion.span>
        <AnimatePresence>
          {unread > 0 && (
            <motion.span key={unread} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring.bouncy}
              className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-cancelled text-white text-[10px] font-bold grid place-items-center ring-2 ring-surface">
              {unread > 99 ? '99+' : unread}
            </motion.span>
          )}
        </AnimatePresence>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.97 }} transition={spring.snappy}
            className="absolute right-0 mt-2 w-[min(92vw,400px)] card !rounded-2xl shadow-lift overflow-hidden origin-top-right">
            <div className="flex items-center justify-between px-4 h-12 border-b border-line">
              <div className="font-display font-bold">Notifications</div>
              <div className="flex items-center gap-1">
                <button className="btn-ghost !h-8 !px-2" title={prefs.sound ? 'Mute chime' : 'Unmute chime'} onClick={() => updatePrefs({ sound: !prefs.sound })}>{prefs.sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</button>
                <button className={clsx('btn-ghost !h-8 !px-2', prefs.desktop && 'text-primary')} title="Desktop notifications" onClick={async () => {
                  if (!prefs.desktop && 'Notification' in window) { const p = await Notification.requestPermission(); updatePrefs({ desktop: p === 'granted' }); } else updatePrefs({ desktop: false });
                }}><MonitorSmartphone className="h-4 w-4" /></button>
                {unread > 0 && <button className="btn-ghost !h-8 !px-2 text-xs" onClick={() => readAll.mutate()}><CheckCheck className="h-4 w-4" />Read all</button>}
              </div>
            </div>
            <div className="max-h-[420px] overflow-y-auto">
              {(data?.items || []).slice(0, 8).map(n => <NotifRow key={n.id} n={n} now={now} compact />)}
              {!data?.items?.length && <div className="p-8 text-center text-sm text-ink-3">You're all caught up ✨</div>}
            </div>
            <button className="w-full h-11 text-sm font-semibold text-primary hover:bg-surface-2 border-t border-line" onClick={() => { setOpen(false); nav('/alerts'); }}>Open notification centre</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function NotifRow({ n, now, compact, onRead, onAck }) {
  const meta = NOTIF[n.type] || NOTIF.system;
  const Icon = meta.icon;
  const unread = !n.readAt;
  return (
    <motion.div layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={spring.gentle}
      className={clsx('group relative flex gap-3 px-4 py-3 border-b border-line/60 last:border-0 transition-colors', unread ? 'bg-primary/[0.035]' : '', !compact && 'hover:bg-surface-2/60')}
      onMouseEnter={() => unread && onRead?.(n)}>
      {unread && <span className="absolute left-1.5 top-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-primary" />}
      <div className={clsx('shrink-0 h-9 w-9 rounded-xl grid place-items-center', toneSoft(meta.color))}><Icon className={clsx('h-[18px] w-[18px]', toneText(meta.color))} /></div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={clsx('text-[10.5px] font-bold uppercase tracking-wider', toneText(meta.color))}>{meta.label}</span>
          {n.severity === 'critical' && <span className="chip !h-4 bg-cancelled text-white">Urgent</span>}
          <span className="ml-auto text-[11px] text-ink-3 whitespace-nowrap">{relTime(n.createdAt, now)}</span>
        </div>
        <div className={clsx('text-sm leading-snug mt-0.5', unread ? 'font-semibold text-ink' : 'text-ink-2')}>{n.title}</div>
        {n.body && <div className={clsx('text-xs text-ink-2 mt-0.5', compact && 'line-clamp-2')}>{n.body}</div>}
        {!compact && n.type === 'broadcast' && (
          <div className="mt-2">{n.ackAt ? <span className="chip bg-live/10 text-live"><CheckCheck className="h-3 w-3" />Acknowledged</span> : <button className="btn-outline !h-7 !px-3 text-xs" onClick={() => onAck?.(n)}>Got it</button>}</div>
        )}
      </div>
    </motion.div>
  );
}

function UserMenu({ compact }) {
  const { user, logout } = useApp();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  if (!user) return null;
  return (
    <div className="relative">
      <button onClick={() => setOpen(o => !o)} className={clsx('flex items-center gap-2', !compact && 'w-full p-2 rounded-xl hover:bg-surface-2')}>
        <Avatar name={user.name || user.username} size={40} ring />
        {!compact && <div className="text-left min-w-0"><div className="text-sm font-semibold truncate">{user.name}</div><div className="text-xs text-ink-3 capitalize">{user.role}</div></div>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, scale: 0.95, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={spring.snappy}
            className={clsx('absolute z-50 w-64 card !rounded-2xl shadow-lift p-2', compact ? 'left-14 bottom-0' : 'bottom-14 left-0')}>
            <div className="flex items-center gap-3 p-2">
              <Avatar name={user.name || user.username} size={40} />
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">{user.name}</div>
                <div className="text-xs text-ink-3 truncate">{user.email}</div>
              </div>
            </div>
            <div className="h-px bg-line my-1" />
            <button className="w-full flex items-center gap-2 h-10 px-3 rounded-xl text-sm font-medium hover:bg-surface-2" onClick={() => { setOpen(false); nav('/profile'); }}>
              <UserRound className="h-4 w-4" />My profile
            </button>
            <button className="w-full flex items-center gap-2 h-10 px-3 rounded-xl text-sm font-medium hover:bg-surface-2" onClick={() => { setOpen(false); nav('/notices'); }}>
              <Newspaper className="h-4 w-4" />Notice board
            </button>
            <button className="w-full flex items-center gap-2 h-10 px-3 rounded-xl text-sm font-medium text-cancelled hover:bg-cancelled/10" onClick={() => { logout(); nav('/login'); }}>
              <LogOut className="h-4 w-4" />Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const { data } = useQuery({ queryKey: ['search', q], queryFn: () => get(`/search?q=${encodeURIComponent(q)}`), enabled: q.trim().length > 1 });
  useEffect(() => {
    const h = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); } if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const go = (type, value) => { setOpen(false); setQ(''); nav(`/explorer?${type}=${encodeURIComponent(value)}`); };
  return (
    <>
      <button onClick={() => setOpen(true)} className="hidden lg:flex items-center gap-2 h-9 w-64 px-3 rounded-xl border border-line bg-surface text-sm text-ink-3 hover:border-primary/40 transition">
        <Search className="h-4 w-4" />Search sections, teachers, rooms…<kbd className="ml-auto text-[10px] font-semibold border border-line rounded px-1.5 py-0.5">⌘K</kbd>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-50 bg-ink/30 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)}>
            <motion.div className="w-full max-w-xl card !rounded-2xl shadow-lift overflow-hidden" initial={{ scale: 0.96, y: -10 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.96 }} transition={spring.snappy} onClick={e => e.stopPropagation()}>
              <div className="flex items-center gap-3 px-4 h-14 border-b border-line">
                <Search className="h-5 w-5 text-ink-3" />
                <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Try B16, Panda, C7, T&NM…" className="flex-1 bg-transparent outline-none text-[15px]" />
                <button onClick={() => setOpen(false)}><X className="h-4 w-4 text-ink-3" /></button>
              </div>
              <div className="max-h-[50vh] overflow-y-auto p-2">
                {data && <SearchGroup title="Sections" items={data.sections} render={s => s} onPick={s => go('section', s)} />}
                {data && <SearchGroup title="Teachers" items={data.teachers} render={t => <span className="flex items-center gap-2"><Avatar name={t.name} size={24} />{t.name}</span>} onPick={t => go('teacher', t.id)} />}
                {data && <SearchGroup title="Rooms" items={data.rooms} render={r => r} onPick={r => go('room', r)} />}
                {data && <SearchGroup title="Courses" items={data.courses} render={c => `${c.courseCode} · ${c.courseName}`} onPick={c => go('course', c.courseCode)} />}
                {q.trim().length < 2 && <div className="p-6 text-center text-sm text-ink-3">Type at least two characters</div>}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function SearchGroup({ title, items, render, onPick }) {
  if (!items?.length) return null;
  return (
    <div className="mb-2">
      <div className="label px-2 py-1">{title}</div>
      {items.slice(0, 6).map((it, i) => (
        <button key={i} onClick={() => onPick(it)} className="w-full text-left px-3 h-10 rounded-xl text-sm hover:bg-primary/10 hover:text-primary flex items-center">{render(it)}</button>
      ))}
    </div>
  );
}

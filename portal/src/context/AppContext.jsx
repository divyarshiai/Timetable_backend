import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { getSession, setSession, post, get } from '../lib/api';
import { NOTIF } from '../lib/status';
import { playChime } from '../lib/chime';

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

/* ---------- demo clock: server snapshot + local drift ---------- */
function makeClock(snap) {
  const receivedAt = Date.now();
  return {
    ...snap,
    now: () => (snap.mode === 'virtual' ? snap.now + (Date.now() - receivedAt) * (snap.speed || 1) : Date.now())
  };
}

/** Re-render every `ms` with the current (demo) time */
export function useNow(ms = 1000) {
  const { clock } = useApp();
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick(x => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
  return clock.now();
}

export function AppProvider({ children }) {
  const qc = useQueryClient();
  const [session, setSess] = useState(getSession);
  const [clock, setClock] = useState(() => makeClock({ mode: 'real', speed: 1, now: Date.now() }));
  const [conn, setConn] = useState('offline');
  const [bellPulse, setBellPulse] = useState(0);
  const [banner, setBanner] = useState(null);
  const [prefs, setPrefs] = useState(() => {
    try { return { sound: true, desktop: false, ...JSON.parse(localStorage.getItem('tt.prefs') || '{}') }; } catch { return { sound: true, desktop: false }; }
  });
  const socketRef = useRef(null);
  const listeners = useRef(new Set());
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const updatePrefs = useCallback(p => {
    setPrefs(prev => {
      const next = { ...prev, ...p };
      localStorage.setItem('tt.prefs', JSON.stringify(next));
      return next;
    });
  }, []);

  const login = useCallback(s => { setSession(s); setSess(s); }, []);
  const logout = useCallback(() => {
    setSession(null); setSess(null); qc.clear();
    socketRef.current?.disconnect();
  }, [qc]);

  useEffect(() => {
    const h = () => { setSess(null); qc.clear(); };
    window.addEventListener('tt:logout', h);
    return () => window.removeEventListener('tt:logout', h);
  }, [qc]);

  // Initial clock (works before login too)
  useEffect(() => { get('/demo/clock').then(s => setClock(makeClock(s))).catch(() => {}); }, []);

  /** Subscribe to raw socket events from components (admin feed, receipts...) */
  const on = useCallback((event, fn) => {
    const entry = { event, fn };
    listeners.current.add(entry);
    return () => listeners.current.delete(entry);
  }, []);

  useEffect(() => {
    if (!session?.token) return;
    const socket = io({ auth: { token: session.token }, transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    const fire = (event, payload) => { for (const l of listeners.current) if (l.event === event) l.fn(payload); };

    socket.on('connect', () => {
      setConn('live');
      // Catch up on anything missed while disconnected
      qc.invalidateQueries();
    });
    socket.on('disconnect', () => setConn('reconnecting'));
    socket.io.on('reconnect_attempt', () => setConn('reconnecting'));
    socket.on('connect_error', err => {
      setConn('reconnecting');
      // Token no longer valid (e.g. demo data was reset): back to the login screen
      if (err?.message === 'unauthorized') { setSession(null); setSess(null); qc.clear(); }
    });

    socket.on('demo:clock', snap => {
      setClock(makeClock(snap));
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['occurrences'] });
      fire('demo:clock', snap);
    });

    socket.on('notification:new', n => {
      qc.setQueryData(['notifications', 'all'], old => old ? { ...old, items: [n, ...old.items.filter(x => x.id !== n.id)], unreadCount: (old.unreadCount || 0) + 1 } : old);
      qc.invalidateQueries({ queryKey: ['notifications'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setBellPulse(x => x + 1);
      const meta = NOTIF[n.type] || NOTIF.system;
      const urgent = n.severity === 'critical' || n.severity === 'warning';
      toast.custom(id => <NotifToast n={n} meta={meta} id={id} />, { duration: urgent ? 9000 : 6000 });
      if (n.type === 'broadcast' && n.severity === 'critical') setBanner(n);
      if (prefsRef.current.sound) playChime(urgent ? 'urgent' : n.type === 'reminder' ? 'soft' : 'alert');
      if (prefsRef.current.desktop && 'Notification' in window && Notification.permission === 'granted' && document.hidden) {
        try { new Notification(n.title, { body: n.body, icon: '/kiit-logo.png', tag: n.id }); } catch { /* ignore */ }
      }
      fire('notification:new', n);
    });
    socket.on('notification:read', p => { qc.invalidateQueries({ queryKey: ['notifications'] }); fire('notification:read', p); });
    socket.on('occurrence:changed', p => {
      qc.invalidateQueries({ queryKey: ['occurrences'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['occurrence'] });
      fire('occurrence:changed', p);
    });
    socket.on('timetable:published', p => { qc.invalidateQueries(); fire('timetable:published', p); });
    socket.on('broadcast:new', p => { qc.invalidateQueries({ queryKey: ['broadcasts'] }); fire('broadcast:new', p); });
    socket.on('receipts:update', p => { qc.invalidateQueries({ queryKey: ['changes'] }); fire('receipts:update', p); });
    socket.on('activity', p => { qc.invalidateQueries({ queryKey: ['admin'] }); fire('activity', p); });
    socket.on('presence', p => fire('presence', p));
    return () => { socket.disconnect(); socketRef.current = null; setConn('offline'); };
  }, [session?.token, qc]);

  const value = useMemo(() => ({
    session, user: session?.user, login, logout, clock, conn, bellPulse, banner, setBanner, on, prefs, updatePrefs
  }), [session, login, logout, clock, conn, bellPulse, banner, on, prefs, updatePrefs]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

function NotifToast({ n, meta, id }) {
  const Icon = meta.icon;
  return (
    <div className="w-[min(92vw,380px)] card !rounded-2xl p-3.5 flex gap-3 items-start shadow-lift" onClick={() => toast.dismiss(id)}>
      <div className={`shrink-0 h-10 w-10 rounded-xl grid place-items-center ${toneSoft(meta.color)}`}>
        <Icon className={`h-5 w-5 ${toneText(meta.color)}`} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={`text-[11px] font-bold uppercase tracking-wider ${toneText(meta.color)}`}>{meta.label}</span>
          {n.severity === 'critical' && <span className="chip bg-cancelled text-white !h-5">Urgent</span>}
        </div>
        <div className="font-semibold text-sm text-ink leading-snug mt-0.5">{n.title}</div>
        {n.body && <div className="text-xs text-ink-2 mt-0.5 line-clamp-2">{n.body}</div>}
      </div>
    </div>
  );
}

const SOFT = { scheduled: 'bg-scheduled/10', cancelled: 'bg-cancelled/10', rescheduled: 'bg-rescheduled/10', room: 'bg-room/10', late: 'bg-late/10', extra: 'bg-extra/10', live: 'bg-live/10', violet: 'bg-violet/10', primary: 'bg-primary/10', 'ink-3': 'bg-ink-3/10' };
const TEXT = { scheduled: 'text-scheduled', cancelled: 'text-cancelled', rescheduled: 'text-rescheduled', room: 'text-room', late: 'text-late', extra: 'text-extra', live: 'text-live', violet: 'text-violet', primary: 'text-primary', 'ink-3': 'text-ink-3' };
export const toneSoft = c => SOFT[c] || SOFT.primary;
export const toneText = c => TEXT[c] || TEXT.primary;

export async function personaLogin(key) {
  return post('/demo/login-as', { key }).catch(e => { throw e; });
}

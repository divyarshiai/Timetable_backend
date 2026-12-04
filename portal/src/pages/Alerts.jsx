import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence } from 'framer-motion';
import { Link } from 'react-router-dom';
import { CheckCheck, BellOff, Bell, BellRing, CalendarDays, Megaphone, ArrowRightLeft, Volume2, MonitorSmartphone, ShieldCheck, Newspaper } from 'lucide-react';
import { get, post } from '../lib/api';
import { useApp, useNow } from '../context/AppContext';
import { NOTIF, TONE } from '../lib/status';
import { NotifRow } from '../components/Shell';
import { EmptyState, PageBanner, Panel, Segmented, Skeleton } from '../components/ui';
import { dateKey, fmtLongDay } from '../lib/time';

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'changes', label: 'Changes' },
  { value: 'reminders', label: 'Reminders' },
  { value: 'announcements', label: 'Announcements' }
];

export default function Alerts() {
  const [tab, setTab] = useState('all');
  const now = useNow(30000);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['notifications', tab], queryFn: () => get(`/me/notifications?limit=100${tab === 'all' ? '' : `&type=${tab}`}`) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['notifications'] });
  const read = useMutation({ mutationFn: n => post(`/me/notifications/${n.id}/read`), onSuccess: refresh });
  const ack = useMutation({ mutationFn: n => post(`/me/notifications/${n.id}/ack`), onSuccess: refresh });
  const readAll = useMutation({ mutationFn: () => post('/me/notifications/read-all'), onSuccess: refresh });
  const items = data?.items || [];

  // Group by day
  const groups = [];
  for (const n of items) {
    const k = dateKey(n.createdAt);
    if (!groups.length || groups[groups.length - 1].key !== k) groups.push({ key: k, items: [] });
    groups[groups.length - 1].items.push(n);
  }
  const today = dateKey(now);

  const allQ = useQuery({ queryKey: ['notifications', 'all'], queryFn: () => get('/me/notifications?limit=100') });
  const all = allQ.data?.items || [];
  const byType = {};
  for (const n of all) byType[n.type] = (byType[n.type] || 0) + 1;
  const todayCount = all.filter(n => dateKey(n.createdAt) === today).length;
  const acked = all.filter(n => n.ackAt || n.readAt).length;

  return (
    <div>
      <PageBanner icon={Bell} eyebrow="Notification centre" title="Your alerts"
        subtitle="Every class change, reminder and announcement, the moment it happens."
        actions={<button className="btn-banner" disabled={!data?.unreadCount} onClick={() => readAll.mutate()}><CheckCheck className="h-4 w-4" />Mark all read</button>}
        stats={[
          { icon: BellRing, label: 'Unread', value: allQ.data?.unreadCount || 0 },
          { icon: CalendarDays, label: 'Today', value: todayCount },
          { icon: ArrowRightLeft, label: 'Class changes', value: all.filter(n => !['reminder', 'broadcast', 'system', 'timetable_updated'].includes(n.type)).length },
          { icon: CheckCheck, label: 'Seen', value: acked }
        ]} />
      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          <Segmented id="alerts" options={TABS} value={tab} onChange={setTab} className="mb-4" />
          {isLoading ? <div className="space-y-2">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-20 !rounded-2xl" />)}</div> : (
            items.length ? groups.map(g => (
              <div key={g.key} className="mb-5">
                <div className="label mb-2 px-1">{g.key === today ? 'Today' : fmtLongDay(g.items[0].createdAt)}</div>
                <div className="card !rounded-2xl overflow-hidden">
                  <AnimatePresence initial={false}>
                    {g.items.map(n => <NotifRow key={n.id} n={n} now={now} onRead={x => read.mutate(x)} onAck={x => ack.mutate(x)} />)}
                  </AnimatePresence>
                </div>
              </div>
            )) : <div className="card !rounded-2xl"><EmptyState icon={BellOff} title="Nothing here yet" body="When a class changes or is about to start, you'll see it here first." /></div>
          )}
        </div>
        <aside className="space-y-5 min-w-0">
          <Panel icon={BellRing} title="By type">
            <div className="p-4 space-y-3">
              {Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([type, count]) => {
                const meta = NOTIF[type] || NOTIF.system;
                const tone = TONE[meta.color] || TONE.primary;
                return (
                  <div key={type} className="flex items-center gap-3">
                    <span className={`h-8 w-8 rounded-lg grid place-items-center ${tone.soft}`}><meta.icon className={`h-4 w-4 ${tone.text}`} /></span>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between text-xs font-semibold"><span>{meta.label}</span><span className="text-ink-3">{count}</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-line overflow-hidden"><div className={`h-full rounded-full ${tone.bg}`} style={{ width: `${Math.max(6, (count / Math.max(1, all.length)) * 100)}%` }} /></div>
                    </div>
                  </div>
                );
              })}
              {!all.length && <div className="text-xs text-ink-3">No alerts yet.</div>}
            </div>
          </Panel>
          <AlertSettings />
          <Panel icon={ShieldCheck} title="How alerts work">
            <ul className="p-4 space-y-2.5 text-xs text-ink-2">
              <li className="flex gap-2"><span className="h-5 w-5 shrink-0 rounded-full bg-primary/10 text-primary grid place-items-center text-[10px] font-bold">1</span>Faculty change a class in two taps.</li>
              <li className="flex gap-2"><span className="h-5 w-5 shrink-0 rounded-full bg-primary/10 text-primary grid place-items-center text-[10px] font-bold">2</span>Only the students of that section get an alert, within a second.</li>
              <li className="flex gap-2"><span className="h-5 w-5 shrink-0 rounded-full bg-primary/10 text-primary grid place-items-center text-[10px] font-bold">3</span>Reminders arrive 10 minutes before every class.</li>
            </ul>
            <div className="px-4 pb-4"><Link to="/notices" className="btn-outline w-full"><Newspaper className="h-4 w-4" />Open notice board</Link></div>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

function AlertSettings() {
  const { prefs, updatePrefs } = useApp();
  const Row = ({ icon: Icon, label, on, onClick }) => (
    <button onClick={onClick} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-surface-2/60">
      <Icon className="h-4 w-4 text-ink-3" /><span className="flex-1 text-sm font-medium">{label}</span>
      <span className={`relative h-6 w-11 rounded-full transition-colors ${on ? 'bg-primary' : 'bg-line'}`}><span className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all" style={{ left: on ? 22 : 2 }} /></span>
    </button>
  );
  return (
    <Panel icon={Volume2} title="Alert settings" right={<Link to="/profile" className="text-xs font-semibold text-primary">More</Link>}>
      <div className="divide-y divide-line/70">
        <Row icon={Volume2} label="Chime on new alerts" on={prefs.sound} onClick={() => updatePrefs({ sound: !prefs.sound })} />
        <Row icon={MonitorSmartphone} label="Desktop notifications" on={prefs.desktop} onClick={async () => { if (!prefs.desktop && 'Notification' in window && Notification.permission !== 'granted') await Notification.requestPermission(); updatePrefs({ desktop: !prefs.desktop }); }} />
      </div>
    </Panel>
  );
}

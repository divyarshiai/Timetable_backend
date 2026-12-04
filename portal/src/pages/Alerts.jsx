import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence } from 'framer-motion';
import { CheckCheck, BellOff } from 'lucide-react';
import { get, post } from '../lib/api';
import { useNow } from '../context/AppContext';
import { NotifRow } from '../components/Shell';
import { EmptyState, PageHeader, Segmented, Skeleton } from '../components/ui';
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

  return (
    <div className="max-w-3xl">
      <PageHeader title="Notification centre" subtitle={data ? `${data.unreadCount} unread` : ' '}
        right={<button className="btn-outline" disabled={!data?.unreadCount} onClick={() => readAll.mutate()}><CheckCheck className="h-4 w-4" />Mark all read</button>} />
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
  );
}

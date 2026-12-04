import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { get } from '../../lib/api';
import { useNow } from '../../context/AppContext';
import { useUndo } from '../../components/TeacherActions';
import { ChangeRow } from '../teacher/TeacherToday';
import { EmptyState, PageHeader, Segmented, Skeleton } from '../../components/ui';

export default function ChangesLog() {
  const now = useNow(30000);
  const undo = useUndo();
  const [status, setStatus] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['changes', 'all', status], queryFn: () => get(`/changes?receipts=1&limit=150${status ? `&status=${status}` : ''}`) });
  return (
    <div className="max-w-4xl">
      <PageHeader title="Changes log" subtitle="Every class change, who made it, and how many people have seen the alert." />
      <Segmented id="chg" className="mb-4" value={status} onChange={setStatus} options={[{ value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'reverted', label: 'Undone' }, { value: 'superseded', label: 'Replaced' }]} />
      {isLoading ? <Skeleton className="h-96 !rounded-2xl" /> : (
        <div className="card !rounded-2xl overflow-hidden">
          {data?.length ? data.map(c => (
            <div key={c.id} className="relative">
              <ChangeRow c={c} now={now} onUndo={id => undo.mutate(id)} />
              {c.by && <div className="absolute right-4 top-3 text-[11px] text-ink-3 hidden sm:block">by {c.by.name}</div>}
            </div>
          )) : <EmptyState icon={History} title="No changes" body="Changes made by faculty or the office appear here." />}
        </div>
      )}
    </div>
  );
}

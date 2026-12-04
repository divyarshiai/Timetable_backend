import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { get } from '../../lib/api';
import { useNow } from '../../context/AppContext';
import { useUndo } from '../../components/TeacherActions';
import { ChangeRow } from './TeacherToday';
import { EmptyState, PageHeader, Skeleton } from '../../components/ui';

export default function MyChanges() {
  const now = useNow(30000);
  const undo = useUndo();
  const { data, isLoading } = useQuery({ queryKey: ['changes', 'mine'], queryFn: () => get('/changes?receipts=1&limit=100') });
  const active = (data || []).filter(c => c.status === 'active').length;
  return (
    <div className="max-w-3xl">
      <PageHeader title="My changes" subtitle={data ? `${data.length} changes · ${active} active · live read receipts` : ' '} />
      {isLoading ? <Skeleton className="h-80 !rounded-2xl" /> : (
        <div className="card !rounded-2xl overflow-hidden">
          {data?.length ? data.map(c => <ChangeRow key={c.id} c={c} now={now} onUndo={id => undo.mutate(id)} />)
            : <EmptyState icon={History} title="No changes yet" body="When you change a room, reschedule or cancel a class, it shows up here with who has seen it." />}
        </div>
      )}
    </div>
  );
}

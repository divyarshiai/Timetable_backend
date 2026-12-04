import { useState } from 'react';
import Week from '../Week';
import { ActionSheet } from '../../components/TeacherActions';
import { DrawerActions } from './TeacherToday';

export default function TeacherWeek() {
  const [sheet, setSheet] = useState(null);
  const Drawer = ({ occ, onDone }) => <DrawerActions occ={occ} onAction={a => { onDone(); setSheet({ occ, action: a }); }} />;
  return (
    <>
      <Week DrawerActions={Drawer} />
      <ActionSheet occ={sheet?.occ} action={sheet?.action} onClose={() => setSheet(null)} />
    </>
  );
}

import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context/AppContext';
import Shell from './components/Shell';
import Login from './pages/Login';
import Today from './pages/Today';
import Week from './pages/Week';
import Alerts from './pages/Alerts';
import { Skeleton } from './components/ui';

const TeacherToday = lazy(() => import('./pages/teacher/TeacherToday'));
const TeacherWeek = lazy(() => import('./pages/teacher/TeacherWeek'));
const MyChanges = lazy(() => import('./pages/teacher/MyChanges'));
const Command = lazy(() => import('./pages/admin/Command'));
const Upload = lazy(() => import('./pages/admin/Upload'));
const Broadcast = lazy(() => import('./pages/admin/Broadcast'));
const Explorer = lazy(() => import('./pages/admin/Explorer'));
const ChangesLog = lazy(() => import('./pages/admin/ChangesLog'));
const DemoControl = lazy(() => import('./pages/admin/DemoControl'));
const Notices = lazy(() => import('./pages/Notices'));
const Profile = lazy(() => import('./pages/Profile'));

const HOME = { admin: '/command', teacher: '/today', student: '/today' };

function Guard({ roles, children }) {
  const { user } = useApp();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={HOME[user.role] || '/login'} replace />;
  return children;
}

const Lazy = ({ children }) => <Suspense fallback={<Skeleton className="h-[60vh] !rounded-2xl" />}>{children}</Suspense>;

export default function App() {
  const { user } = useApp();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to={HOME[user.role]} replace /> : <Login />} />
      <Route element={<Guard><Shell /></Guard>}>
        <Route path="/" element={<Navigate to={HOME[user?.role] || '/login'} replace />} />
        <Route path="/today" element={<Guard roles={['student', 'teacher']}>{user?.role === 'teacher' ? <Lazy><TeacherToday /></Lazy> : <Today />}</Guard>} />
        <Route path="/week" element={<Guard roles={['student', 'teacher']}>{user?.role === 'teacher' ? <Lazy><TeacherWeek /></Lazy> : <Week />}</Guard>} />
        <Route path="/alerts" element={<Alerts />} />
        <Route path="/notices" element={<Lazy><Notices /></Lazy>} />
        <Route path="/profile" element={<Lazy><Profile /></Lazy>} />
        <Route path="/changes" element={<Guard roles={['teacher', 'admin']}><Lazy>{user?.role === 'admin' ? <ChangesLog /> : <MyChanges />}</Lazy></Guard>} />
        <Route path="/command" element={<Guard roles={['admin']}><Lazy><Command /></Lazy></Guard>} />
        <Route path="/upload" element={<Guard roles={['admin']}><Lazy><Upload /></Lazy></Guard>} />
        <Route path="/broadcast" element={<Guard roles={['admin']}><Lazy><Broadcast /></Lazy></Guard>} />
        <Route path="/explorer" element={<Guard roles={['admin']}><Lazy><Explorer /></Lazy></Guard>} />
        <Route path="/demo" element={<Guard roles={['admin']}><Lazy><DemoControl /></Lazy></Guard>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useApp } from './context/AppContext';
import Shell from './components/Shell';
import Login from './pages/Login';
import Today from './pages/Today';
import Week from './pages/Week';
import Alerts from './pages/Alerts';
import { Skeleton } from './components/ui';

// Pages load on demand; once the first page is up, the rest are fetched in the background
const pages = {
  TeacherToday: () => import('./pages/teacher/TeacherToday'),
  TeacherWeek: () => import('./pages/teacher/TeacherWeek'),
  MyChanges: () => import('./pages/teacher/MyChanges'),
  Command: () => import('./pages/admin/Command'),
  Upload: () => import('./pages/admin/Upload'),
  Broadcast: () => import('./pages/admin/Broadcast'),
  Explorer: () => import('./pages/admin/Explorer'),
  ChangesLog: () => import('./pages/admin/ChangesLog'),
  DemoControl: () => import('./pages/admin/DemoControl'),
  Notices: () => import('./pages/Notices'),
  Profile: () => import('./pages/Profile'),
};
const TeacherToday = lazy(pages.TeacherToday);
const TeacherWeek = lazy(pages.TeacherWeek);
const MyChanges = lazy(pages.MyChanges);
const Command = lazy(pages.Command);
const Upload = lazy(pages.Upload);
const Broadcast = lazy(pages.Broadcast);
const Explorer = lazy(pages.Explorer);
const ChangesLog = lazy(pages.ChangesLog);
const DemoControl = lazy(pages.DemoControl);
const Notices = lazy(pages.Notices);
const Profile = lazy(pages.Profile);
if (typeof window !== 'undefined') {
  const preload = () => Object.values(pages).forEach(load => load().catch(() => {}));
  const idle = fn => ('requestIdleCallback' in window ? window.requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 0));
  window.addEventListener('load', () => setTimeout(() => idle(preload), 1500), { once: true });
}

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

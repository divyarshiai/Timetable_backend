import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import clsx from 'clsx';
import {
  UserRound, Mail, IdCard, Building2, GraduationCap, Layers, BookOpen, Bell, Volume2, MonitorSmartphone, Moon, Presentation,
  LogOut, ShieldCheck, UploadCloud, Megaphone, Table2, Clock3, History, CalendarDays, Users
} from 'lucide-react';
import { get } from '../lib/api';
import { useApp } from '../context/AppContext';
import { playChime } from '../lib/chime';
import { Avatar, CourseBadge, PageBanner, Panel, Skeleton, stagger } from '../components/ui';

export default function Profile() {
  const { user, prefs, updatePrefs, logout } = useApp();
  const nav = useNavigate();
  const { data, isLoading } = useQuery({ queryKey: ['me'], queryFn: () => get('/me') });
  const me = data?.user || user || {};
  const courses = data?.courses || [];
  const role = me.role || user?.role;
  const roleLabel = role === 'admin' ? 'Timetable office' : role === 'teacher' ? 'Faculty' : 'Student';
  const sections = data?.sections || [];

  const stats = role === 'student'
    ? [{ icon: Users, label: 'Section', value: me.homeSection || '–' }, { icon: Layers, label: 'Scheme', value: me.scheme || '–' }, { icon: BookOpen, label: 'Courses', value: courses.length }]
    : role === 'teacher'
      ? [{ icon: Users, label: 'Sections', value: sections.length }, { icon: BookOpen, label: 'Courses', value: new Set(courses.map(c => c.courseCode)).size }, { icon: Building2, label: 'Department', value: me.department || '–' }]
      : [{ icon: ShieldCheck, label: 'Access', value: 'Admin' }, { icon: Megaphone, label: 'Can broadcast', value: 'Yes' }, { icon: UploadCloud, label: 'Can publish', value: 'Yes' }];

  return (
    <div>
      <PageBanner icon={UserRound} eyebrow={roleLabel} title={me.name || 'Profile'}
        subtitle={role === 'teacher' ? `${me.designation || 'Faculty'} · ${me.department || 'KIIT'}` : role === 'student' ? `B.Tech · Section ${me.homeSection || ''} · Scheme ${me.scheme || ''}` : 'Kalinga Institute of Industrial Technology'}
        actions={<div className="hidden sm:block rounded-full p-1 bg-white/20 border border-white/30"><Avatar name={me.name || ''} size={72} /></div>}
        stats={stats} />

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="space-y-5 min-w-0">
          <Panel icon={IdCard} title="About">
            <div className="grid sm:grid-cols-2">
              <Field icon={UserRound} label="Full name" value={me.name} />
              <Field icon={ShieldCheck} label="Role" value={roleLabel} />
              <Field icon={Mail} label="Email" value={me.email || '–'} />
              <Field icon={IdCard} label={role === 'student' ? 'Roll number' : 'Staff ID'} value={me.studentId || me.username || '–'} />
              {role === 'student' && <Field icon={GraduationCap} label="Programme" value="B.Tech, first year" />}
              {role === 'student' && <Field icon={Users} label="Section · Scheme" value={`${me.homeSection || '–'} · Scheme ${me.scheme || '–'}`} />}
              {role === 'teacher' && <Field icon={Building2} label="Department" value={me.department || '–'} />}
              {role === 'teacher' && <Field icon={GraduationCap} label="Designation" value={me.designation || 'Faculty'} />}
              {role === 'admin' && <Field icon={Building2} label="Office" value="Timetable office, Campus 3" />}
            </div>
          </Panel>

          {role !== 'admin' ? (
            <Panel icon={BookOpen} title={role === 'teacher' ? 'Classes you teach' : 'Your courses'} right={<Link to="/week" className="text-xs font-semibold text-primary">See week</Link>}>
              {isLoading ? <div className="p-4"><Skeleton className="h-40" /></div> : (
                <motion.div className="grid sm:grid-cols-2 gap-3 p-4" variants={stagger.container} initial="hidden" animate="show">
                  {courses.map(c => (
                    <motion.div key={c.courseCode + c.section} variants={stagger.item} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:shadow-card transition-shadow">
                      <CourseBadge code={c.courseCode} size={40} />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{c.courseName}</div>
                        <div className="text-[11px] text-ink-3">{c.courseCode} · Section {c.section} · Scheme {c.scheme}</div>
                      </div>
                    </motion.div>
                  ))}
                  {!courses.length && <div className="text-sm text-ink-3">No courses yet.</div>}
                </motion.div>
              )}
            </Panel>
          ) : (
            <Panel icon={ShieldCheck} title="Office tools">
              <div className="grid sm:grid-cols-2 gap-3 p-4">
                {[
                  { to: '/upload', icon: UploadCloud, label: 'Upload timetable', sub: 'Check, preview and publish' },
                  { to: '/broadcast', icon: Megaphone, label: 'Broadcast', sub: 'Reach everyone in a second' },
                  { to: '/explorer', icon: Table2, label: 'Explorer', sub: 'Any section, faculty or room' },
                  { to: '/changes', icon: History, label: 'Changes log', sub: 'Every change with receipts' },
                  { to: '/demo', icon: Clock3, label: 'Demo clock', sub: 'Move time for the demo' },
                  { to: '/notices', icon: CalendarDays, label: 'Notice board', sub: 'Everything published' }
                ].map(t => (
                  <Link key={t.to} to={t.to} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:shadow-lift hover:border-primary/40 transition">
                    <span className="h-10 w-10 rounded-xl bg-gradient-to-br from-primary to-violet grid place-items-center"><t.icon className="h-5 w-5 text-white" /></span>
                    <span><span className="block text-sm font-semibold">{t.label}</span><span className="block text-[11px] text-ink-3">{t.sub}</span></span>
                  </Link>
                ))}
              </div>
            </Panel>
          )}
        </div>

        <aside className="space-y-5 min-w-0">
          <Panel icon={Bell} title="Notifications">
            <div className="divide-y divide-line/70">
              <Toggle icon={Volume2} label="Chime on new alerts" sub="A soft sound when a class changes" on={prefs.sound} onChange={v => updatePrefs({ sound: v })} />
              <Toggle icon={MonitorSmartphone} label="Desktop notifications" sub="Pop-ups even when this tab is hidden" on={prefs.desktop}
                onChange={async v => { if (v && 'Notification' in window && Notification.permission !== 'granted') await Notification.requestPermission(); updatePrefs({ desktop: v }); }} />
              <div className="px-4 py-3"><button className="btn-outline w-full" onClick={() => playChime('alert')}><Volume2 className="h-4 w-4" />Play test chime</button></div>
            </div>
          </Panel>
          <Panel icon={Moon} title="Appearance">
            <div className="divide-y divide-line/70">
              <ClassToggle icon={Moon} label="Dark mode" sub="Easier on the eyes at night" cls="dark" store="theme" />
              <ClassToggle icon={Presentation} label="Presentation mode" sub="Bigger text for a projector" cls="present" />
            </div>
          </Panel>
          <Panel icon={ShieldCheck} title="Session">
            <div className="p-4 space-y-3">
              <div className="text-xs text-ink-2">Signed in on this computer. Your session ends when you close this tab.</div>
              <button className="btn w-full bg-cancelled/10 text-cancelled hover:bg-cancelled/15" onClick={() => { logout(); nav('/login'); }}><LogOut className="h-4 w-4" />Sign out</button>
            </div>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

function Field({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5 border-b border-line/60 sm:[&:nth-last-child(-n+2)]:border-0 last:border-0">
      <span className="h-9 w-9 shrink-0 rounded-xl bg-primary/10 grid place-items-center"><Icon className="h-4 w-4 text-primary" /></span>
      <div className="min-w-0"><div className="text-[11px] text-ink-3">{label}</div><div className="text-sm font-semibold truncate">{value}</div></div>
    </div>
  );
}

function Switch({ on, onChange }) {
  return (
    <button role="switch" aria-checked={on} onClick={() => onChange(!on)} className={clsx('relative h-6 w-11 shrink-0 rounded-full transition-colors', on ? 'bg-primary' : 'bg-line')}>
      <motion.span layout className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow" style={{ left: on ? 22 : 2 }} />
    </button>
  );
}

function Toggle({ icon: Icon, label, sub, on, onChange }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Icon className="h-4 w-4 text-ink-3 shrink-0" />
      <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{label}</div><div className="text-[11px] text-ink-3">{sub}</div></div>
      <Switch on={!!on} onChange={onChange} />
    </div>
  );
}

function ClassToggle({ cls, store, ...rest }) {
  const [on, setOn] = useState(() => document.documentElement.classList.contains(cls));
  return <Toggle {...rest} on={on} onChange={v => { document.documentElement.classList.toggle(cls, v); if (store) localStorage.setItem(store, v ? 'dark' : 'light'); setOn(v); }} />;
}

import { Ban, CalendarClock, DoorOpen, Timer, Sparkles, CheckCircle2, Clock, Radio, ArrowRightLeft, Bell, Megaphone, RotateCcw, FileSpreadsheet, Info } from 'lucide-react';

/** Every status has a colour, an icon and a label (never colour alone). */
export const STATUS = {
  scheduled: { label: 'Scheduled', color: 'scheduled', icon: Clock },
  live: { label: 'Live now', color: 'live', icon: Radio },
  completed: { label: 'Completed', color: 'done', icon: CheckCircle2 },
  cancelled: { label: 'Cancelled', color: 'cancelled', icon: Ban },
  rescheduled: { label: 'Rescheduled', color: 'rescheduled', icon: CalendarClock },
  moved_away: { label: 'Moved', color: 'rescheduled', icon: ArrowRightLeft },
  room_changed: { label: 'Room changed', color: 'room', icon: DoorOpen },
  late: { label: 'Running late', color: 'late', icon: Timer },
  extra: { label: 'Extra class', color: 'extra', icon: Sparkles }
};

/** Badge to show for a class: change status wins, else time phase */
export function displayStatus(o) {
  if (!o) return STATUS.scheduled;
  if (o.status && o.status !== 'scheduled') return { key: o.status, ...STATUS[o.status] };
  if (o.phase === 'live') return { key: 'live', ...STATUS.live };
  if (o.phase === 'completed') return { key: 'completed', ...STATUS.completed };
  return { key: 'scheduled', ...STATUS.scheduled };
}

export const OFF = new Set(['cancelled', 'moved_away']);

export const NOTIF = {
  reminder: { label: 'Reminder', color: 'scheduled', icon: Bell },
  cancelled: { label: 'Cancelled', color: 'cancelled', icon: Ban },
  rescheduled: { label: 'Rescheduled', color: 'rescheduled', icon: CalendarClock },
  room_changed: { label: 'Room changed', color: 'room', icon: DoorOpen },
  late: { label: 'Running late', color: 'late', icon: Timer },
  extra_class: { label: 'Extra class', color: 'extra', icon: Sparkles },
  restored: { label: 'Restored', color: 'live', icon: RotateCcw },
  broadcast: { label: 'Announcement', color: 'violet', icon: Megaphone },
  timetable_updated: { label: 'Timetable', color: 'primary', icon: FileSpreadsheet },
  system: { label: 'System', color: 'ink-3', icon: Info }
};

// Tailwind needs to see full class names, so map colour keys -> classes here.
export const TONE = {
  scheduled: { text: 'text-scheduled', bg: 'bg-scheduled', soft: 'bg-scheduled/10', ring: 'ring-scheduled/30', border: 'border-scheduled' },
  live: { text: 'text-live', bg: 'bg-live', soft: 'bg-live/10', ring: 'ring-live/30', border: 'border-live' },
  done: { text: 'text-done', bg: 'bg-done', soft: 'bg-done/10', ring: 'ring-done/30', border: 'border-done' },
  cancelled: { text: 'text-cancelled', bg: 'bg-cancelled', soft: 'bg-cancelled/10', ring: 'ring-cancelled/30', border: 'border-cancelled' },
  rescheduled: { text: 'text-rescheduled', bg: 'bg-rescheduled', soft: 'bg-rescheduled/10', ring: 'ring-rescheduled/30', border: 'border-rescheduled' },
  room: { text: 'text-room', bg: 'bg-room', soft: 'bg-room/10', ring: 'ring-room/30', border: 'border-room' },
  late: { text: 'text-late', bg: 'bg-late', soft: 'bg-late/10', ring: 'ring-late/30', border: 'border-late' },
  extra: { text: 'text-extra', bg: 'bg-extra', soft: 'bg-extra/10', ring: 'ring-extra/30', border: 'border-extra' },
  violet: { text: 'text-violet', bg: 'bg-violet', soft: 'bg-violet/10', ring: 'ring-violet/30', border: 'border-violet' },
  primary: { text: 'text-primary', bg: 'bg-primary', soft: 'bg-primary/10', ring: 'ring-primary/30', border: 'border-primary' },
  'ink-3': { text: 'text-ink-3', bg: 'bg-ink-3', soft: 'bg-ink-3/10', ring: 'ring-ink-3/30', border: 'border-ink-3' }
};

/** Ten curated course hues: [solid, soft-bg, text] as hex for inline styles */
const HUES = [
  ['#6366F1', '#EEF0FF', '#4338CA'], ['#0EA5E9', '#E6F6FE', '#0369A1'], ['#10B981', '#E7F8F2', '#047857'],
  ['#F59E0B', '#FEF5E3', '#B45309'], ['#EC4899', '#FDEBF4', '#BE185D'], ['#8B5CF6', '#F2EDFF', '#6D28D9'],
  ['#14B8A6', '#E5F7F5', '#0F766E'], ['#F97316', '#FFF0E5', '#C2410C'], ['#84CC16', '#F1F9E3', '#4D7C0F'], ['#06B6D4', '#E3F8FB', '#0E7490']
];
const FIXED = { 'T&NM': 0, PHY: 1, 'PHY LAB': 1, CHEM: 2, 'CHEM LAB': 2, EVS: 8, SCLS: 6, ENG: 4, 'COMM LAB': 4, 'PL(T) & PROGRAMMING LAB': 5, 'ED & GRAPHICS': 3, 'E MECH': 7, 'E MECH LAB': 7, WORKSHOP: 7, BEE: 9, BETC: 9 };
export function courseHue(code = '') {
  if (code in FIXED) return HUES[FIXED[code]];
  let h = 0;
  for (const c of code) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
}
const SHORT = { 'PL(T) & PROGRAMMING LAB': 'PROG', 'ED & GRAPHICS': 'ED&G', WORKSHOP: 'WKSP', 'CHEM LAB': 'CH·L', 'PHY LAB': 'PH·L', 'ENGG LAB': 'EN·L', 'E MECH LAB': 'EM·L', 'E MECH': 'EMEC', 'COMM LAB': 'COMM' };
export function shortCourse(code = '') {
  if (SHORT[code]) return SHORT[code];
  return code.length > 6 ? code.replace(/[^A-Z0-9-]/g, '').slice(0, 6) : code;
}

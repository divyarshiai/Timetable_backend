// All times are shown in IST, whatever the laptop's timezone is.
const ZONE = 'Asia/Kolkata';

const fmt = opts => new Intl.DateTimeFormat('en-IN', { timeZone: ZONE, ...opts });
const timeF = fmt({ hour: 'numeric', minute: '2-digit', hour12: true });
const dayF = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const longDayF = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const weekdayF = fmt({ weekday: 'short' });
const partsF = fmt({ year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export const fmtTime = d => timeF.format(new Date(d)).replace(' ', ' ').toUpperCase();
export const fmtDay = d => dayF.format(new Date(d));
export const fmtLongDay = d => longDayF.format(new Date(d));
export const fmtWeekday = d => weekdayF.format(new Date(d));

/** { y, m, d, h, min, s } in IST */
export function partsIST(d) {
  const o = {};
  for (const p of partsF.formatToParts(new Date(d))) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, min: +o.minute, s: +o.second };
}
export function dateKey(d) {
  const p = partsIST(d);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}
/** Date for a YYYY-MM-DD + HH:MM in IST */
export function atIST(key, hh = 0, mm = 0) {
  return new Date(`${key}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:30`);
}
export function addDays(key, n) {
  const d = atIST(key, 12);
  d.setUTCDate(d.getUTCDate() + n);
  return dateKey(d);
}
export function weekdayOf(key) { const w = atIST(key, 12).getUTCDay(); return w === 0 ? 7 : w; }
export function weekStart(key) { return addDays(key, 1 - weekdayOf(key)); }
export function minutesOfDay(d) { const p = partsIST(d); return p.h * 60 + p.min; }

export function relTime(d, now) {
  const diff = (new Date(d).getTime() - now) / 1000;
  const a = Math.abs(diff);
  const past = diff < 0;
  let s;
  if (a < 45) return past ? 'just now' : 'in a moment';
  if (a < 3600) s = `${Math.round(a / 60)} min`;
  else if (a < 86400) s = `${Math.round(a / 3600)} h`;
  else if (a < 86400 * 7) s = `${Math.round(a / 86400)} d`;
  else return fmtDay(d);
  return past ? `${s} ago` : `in ${s}`;
}

/** "1h 05m" / "12:04" countdown pieces */
export function countdown(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return { h, m, s, total: t };
}

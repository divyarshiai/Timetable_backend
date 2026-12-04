/**
 * Time helpers. All business logic runs in the campus timezone (Asia/Kolkata),
 * never in the laptop's local zone.
 */
const { DateTime } = require('luxon');
const config = require('../config');

const ZONE = config.timezone || 'Asia/Kolkata';

function dt(ms) {
  return DateTime.fromMillis(typeof ms === 'number' ? ms : new Date(ms).getTime(), { zone: ZONE });
}

/** 'YYYY-MM-DD' for an instant */
function dateKeyOf(ms) {
  return dt(ms).toFormat('yyyy-LL-dd');
}

/** Weekday 1 (Mon) .. 7 (Sun) for a date key */
function weekdayOf(dateKey) {
  return DateTime.fromISO(dateKey, { zone: ZONE }).weekday;
}

/** JS Date for a date key + hour/minute in campus time */
function atLocal(dateKey, hour, minute) {
  return DateTime.fromISO(dateKey, { zone: ZONE }).set({ hour, minute, second: 0, millisecond: 0 }).toJSDate();
}

function addDays(dateKey, n) {
  return DateTime.fromISO(dateKey, { zone: ZONE }).plus({ days: n }).toFormat('yyyy-LL-dd');
}

/** Inclusive list of date keys between two keys */
function dateRange(from, to) {
  const out = [];
  let cur = from;
  for (let i = 0; i < 62 && cur <= to; i++) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

/** Monday of the week containing dateKey */
function weekStart(dateKey) {
  const d = DateTime.fromISO(dateKey, { zone: ZONE });
  return d.minus({ days: d.weekday - 1 }).toFormat('yyyy-LL-dd');
}

function parseHHMM(str) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || ''));
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

function fmtTime(date) {
  return dt(date).toFormat('h:mm a');
}

function fmtDay(date) {
  return dt(date).toFormat('ccc d LLL');
}

module.exports = { ZONE, dt, dateKeyOf, weekdayOf, atLocal, addDays, dateRange, weekStart, parseHHMM, fmtTime, fmtDay };

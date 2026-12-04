/**
 * Demo clock. Everything that asks "what time is it?" (today's classes, next
 * class, reminders, "can't change a past class") uses clock.now().
 *
 * mode 'real'    -> wall clock
 * mode 'virtual' -> anchorVirtual + (Date.now() - anchorReal) * speed
 *
 * The state is persisted, so a server restart keeps the demo time.
 */
const { AppState } = require('../models/portal');

let state = { mode: 'real', anchorReal: Date.now(), anchorVirtual: Date.now(), speed: 1 };
const listeners = new Set();

function now() {
  if (state.mode !== 'virtual') return Date.now();
  return Math.round(state.anchorVirtual + (Date.now() - state.anchorReal) * state.speed);
}

function snapshot() {
  return { mode: state.mode, speed: state.mode === 'virtual' ? state.speed : 1, now: now(), serverTime: Date.now() };
}

async function load() {
  try {
    const doc = await AppState().findOne({ key: 'demoClock' }).lean();
    if (doc && doc.value) state = { ...state, ...doc.value };
  } catch (e) {
    console.warn('Demo clock: could not load state:', e.message);
  }
  return snapshot();
}

async function persist() {
  await AppState().updateOne({ key: 'demoClock' }, { $set: { value: state } }, { upsert: true });
}

/**
 * Change the clock.
 * @param {object} opts { mode?: 'real'|'virtual', at?: ISO string|ms, speed?: number, jumpMinutes?: number }
 */
async function set(opts = {}) {
  const current = now();
  const before = current;
  if (opts.mode === 'real') {
    state = { mode: 'real', anchorReal: Date.now(), anchorVirtual: Date.now(), speed: 1 };
  } else {
    let target = current;
    if (opts.at !== undefined) target = typeof opts.at === 'number' ? opts.at : new Date(opts.at).getTime();
    if (opts.jumpMinutes) target += Number(opts.jumpMinutes) * 60000;
    if (Number.isNaN(target)) throw new Error('Invalid time');
    const speed = opts.speed !== undefined ? Math.max(0, Math.min(600, Number(opts.speed) || 1)) : (state.mode === 'virtual' ? state.speed : 1);
    state = { mode: 'virtual', anchorReal: Date.now(), anchorVirtual: target, speed };
  }
  await persist();
  const snap = snapshot();
  for (const fn of listeners) {
    try { fn(snap, before); } catch (e) { console.error('clock listener failed:', e.message); }
  }
  return snap;
}

function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

module.exports = { now, snapshot, load, set, onChange };

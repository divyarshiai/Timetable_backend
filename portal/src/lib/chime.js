// Tiny synthesized chimes (no audio files, works offline).
let ctx = null;
function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

const PATTERNS = {
  soft: [[880, 0, 0.18], [1318.5, 0.12, 0.28]],
  alert: [[659.3, 0, 0.16], [987.8, 0.11, 0.18], [1318.5, 0.22, 0.32]],
  urgent: [[987.8, 0, 0.14], [987.8, 0.18, 0.14], [1318.5, 0.36, 0.36]]
};

export function playChime(kind = 'alert') {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + 0.02;
  for (const [freq, at, dur] of PATTERNS[kind] || PATTERNS.alert) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0 + at);
    g.gain.linearRampToValueAtTime(0.18, t0 + at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    o.connect(g).connect(a.destination);
    o.start(t0 + at);
    o.stop(t0 + at + dur + 0.05);
  }
}

// Browsers need a user gesture before audio can play: unlock on first click.
if (typeof window !== 'undefined') {
  const unlock = () => { ac(); window.removeEventListener('pointerdown', unlock); };
  window.addEventListener('pointerdown', unlock);
}

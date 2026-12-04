import { motion } from 'framer-motion';
import { countdown } from '../lib/time';
import { RollingDigits } from './ui';

/**
 * Ring that fills up as a class approaches (last 60 min), then switches to
 * a green "LIVE" ring that fills through the class.
 */
export function CountdownRing({ startsAt, endsAt, now, size = 168, off }) {
  const s = new Date(startsAt).getTime();
  const e = new Date(endsAt).getTime();
  const live = !off && now >= s && now < e;
  const done = now >= e;
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const progress = off ? 0 : live ? (now - s) / (e - s) : done ? 1 : Math.max(0.02, 1 - Math.min(1, (s - now) / 3600000));
  const stroke = off ? 'rgb(var(--cancelled))' : live ? 'url(#ring-live)' : 'url(#ring-up)';
  const cd = countdown(live ? e - now : s - now);
  const big = cd.h > 0 ? `${cd.h}:${String(cd.m).padStart(2, '0')}` : `${String(cd.m).padStart(2, '0')}:${String(cd.s).padStart(2, '0')}`;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {live && <div className="absolute inset-3 rounded-full bg-live/20 blur-xl animate-pulse" />}
      <svg width={size} height={size} className="-rotate-90 relative">
        <defs>
          <linearGradient id="ring-up" x1="0" x2="1" y1="0" y2="1"><stop offset="0%" stopColor="rgb(var(--primary))" /><stop offset="100%" stopColor="rgb(var(--violet))" /></linearGradient>
          <linearGradient id="ring-live" x1="0" x2="1" y1="0" y2="1"><stop offset="0%" stopColor="#10B981" /><stop offset="100%" stopColor="#14B8A6" /></linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--line))" strokeWidth="10" opacity="0.6" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={stroke} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} initial={false} animate={{ strokeDashoffset: c * (1 - progress) }} transition={{ type: 'spring', stiffness: 60, damping: 20 }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {off ? (
          <div className="font-display font-extrabold text-cancelled text-lg">Cancelled</div>
        ) : done ? (
          <div className="font-display font-extrabold text-ink-3 text-lg">Done</div>
        ) : (
          <>
            <div className={`text-[10px] font-bold uppercase tracking-[0.18em] ${live ? 'text-live' : 'text-ink-3'}`}>{live ? '● Live · ends in' : 'Starts in'}</div>
            <div className="font-display font-extrabold text-ink leading-none mt-1" style={{ fontSize: size * 0.2 }}>
              <RollingDigits text={big} />
            </div>
            <div className="text-[10px] text-ink-3 mt-1 font-medium">{cd.h > 0 ? 'hours : min' : 'min : sec'}</div>
          </>
        )}
      </div>
    </div>
  );
}

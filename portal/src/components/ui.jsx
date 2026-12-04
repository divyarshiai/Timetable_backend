import { useEffect, useRef, useState } from 'react';
import { motion, useSpring, useTransform, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { displayStatus, TONE, courseHue, shortCourse } from '../lib/status';

export const spring = {
  snappy: { type: 'spring', stiffness: 500, damping: 34, mass: 0.8 },
  gentle: { type: 'spring', stiffness: 260, damping: 28 },
  bouncy: { type: 'spring', stiffness: 420, damping: 16 },
  drawer: { type: 'spring', stiffness: 380, damping: 38, mass: 0.9 }
};

export const stagger = {
  container: { hidden: {}, show: { transition: { staggerChildren: 0.05, delayChildren: 0.04 } } },
  item: { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: spring.gentle } }
};

export function LiveDot({ className, color = 'bg-live' }) {
  return (
    <span className={clsx('relative inline-flex h-2.5 w-2.5', className)}>
      <span className={clsx('absolute inline-flex h-full w-full rounded-full opacity-60 animate-ping', color)} />
      <span className={clsx('relative inline-flex h-2.5 w-2.5 rounded-full', color)} />
    </span>
  );
}

export function StatusChip({ occ, status, size = 'md', className }) {
  const s = status || displayStatus(occ);
  const tone = TONE[s.color] || TONE.scheduled;
  const Icon = s.icon;
  return (
    <motion.span layout key={s.key} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.bouncy}
      className={clsx('chip', tone.soft, tone.text, size === 'lg' && '!h-7 !px-3 !text-xs', className)}>
      {s.key === 'live' ? <LiveDot className="!h-2 !w-2 mr-0.5" /> : Icon && <Icon className="h-3 w-3" strokeWidth={2.5} />}
      {occ?.status === 'late' && occ?.override?.lateMinutes ? `${occ.override.lateMinutes} min late` : s.label}
    </motion.span>
  );
}

export function CourseBadge({ code, size = 40, className }) {
  const [solid, soft, text] = courseHue(code);
  const label = shortCourse(code);
  return (
    <div className={clsx('shrink-0 rounded-xl grid place-items-center font-display font-extrabold', className)}
      style={{ width: size, height: size, background: soft, color: text, fontSize: label.length > 4 ? size * 0.24 : size * 0.3, boxShadow: `inset 0 0 0 1px ${solid}22` }}>
      {label}
    </div>
  );
}

/** Number that counts up/down smoothly when it changes */
export function AnimatedNumber({ value, className, format = v => Math.round(v).toLocaleString('en-IN') }) {
  const mv = useSpring(0, { stiffness: 90, damping: 20 });
  const display = useTransform(mv, v => format(v));
  useEffect(() => { mv.set(Number(value) || 0); }, [value, mv]);
  return <motion.span className={clsx('tabular-nums', className)}>{display}</motion.span>;
}

/** Digit that rolls vertically when it changes */
export function RollingDigits({ text, className }) {
  return (
    <span className={clsx('inline-flex tabular-nums', className)}>
      {String(text).split('').map((ch, i) => !/[\d:]/.test(ch) ? <span key={i} className="inline-block" style={{ whiteSpace: 'pre' }}>{ch}</span> : (
        <span key={i} className="relative inline-block overflow-hidden" style={{ width: /\d/.test(ch) ? '0.62em' : '0.3em' }}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={ch} className="inline-block" initial={{ y: '-100%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '100%', opacity: 0 }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}>
              {ch}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

export function Skeleton({ className }) { return <div className={clsx('skeleton', className)} />; }

export function EmptyState({ icon: Icon, title, body, action, className }) {
  return (
    <div className={clsx('flex flex-col items-center text-center py-10 px-6', className)}>
      {Icon && (
        <div className="relative mb-4">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/30 to-violet/30 blur-2xl rounded-full" />
          <div className="relative h-14 w-14 rounded-2xl bg-surface-2 grid place-items-center border border-line animate-float">
            <Icon className="h-6 w-6 text-primary" />
          </div>
        </div>
      )}
      <div className="font-display font-bold text-ink">{title}</div>
      {body && <div className="text-sm text-ink-2 mt-1 max-w-xs">{body}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Avatar({ name = '', size = 36, className, ring }) {
  const initials = name.replace(/^(Dr|Prof)\.\s*/, '').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hues = [['#6366F1', '#8B5CF6'], ['#0EA5E9', '#6366F1'], ['#10B981', '#0EA5E9'], ['#F59E0B', '#EC4899'], ['#EC4899', '#8B5CF6'], ['#14B8A6', '#84CC16']];
  const [a, b] = hues[h % hues.length];
  return (
    <div className={clsx('shrink-0 rounded-full grid place-items-center text-white font-bold select-none', ring && 'ring-2 ring-surface', className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${a}, ${b})` }}>
      {initials}
    </div>
  );
}

/** Segmented control with a sliding pill */
export function Segmented({ options, value, onChange, id, className }) {
  return (
    <div className={clsx('inline-flex p-1 rounded-xl bg-surface-2 border border-line/70', className)}>
      {options.map(o => (
        <button key={o.value} onClick={() => onChange(o.value)}
          className={clsx('relative px-3 h-8 text-xs font-semibold rounded-lg transition-colors', value === o.value ? 'text-ink' : 'text-ink-3 hover:text-ink-2')}>
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-lg bg-surface shadow-card" transition={spring.snappy} />}
          <span className="relative flex items-center gap-1.5">{o.label}{o.count ? <span className="chip !h-4 !px-1.5 bg-primary text-white">{o.count}</span> : null}</span>
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ title, subtitle, right, eyebrow }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        {eyebrow && <div className="label mb-1">{eyebrow}</div>}
        <h1 className="text-2xl sm:text-[28px] font-extrabold text-ink">{title}</h1>
        {subtitle && <p className="text-sm text-ink-2 mt-1">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

/** Wrap a value in this to flash a highlight when it changes */
export function Flash({ value, children, className }) {
  const first = useRef(true);
  const [k, setK] = useState(0);
  useEffect(() => { if (first.current) { first.current = false; return; } setK(x => x + 1); }, [value]);
  return (
    <span className={clsx('relative inline-block', className)}>
      {k > 0 && <motion.span key={k} className="absolute -inset-1 rounded-md bg-room/25" initial={{ opacity: 1, scale: 0.9 }} animate={{ opacity: 0, scale: 1.15 }} transition={{ duration: 1.6 }} />}
      <span className="relative">{children}</span>
    </span>
  );
}

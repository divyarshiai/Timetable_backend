import { useEffect, useRef, useState } from 'react';
import { motion, useSpring, useTransform, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { Bell, CalendarDays, MapPin } from 'lucide-react';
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

/** Close a drawer or sheet with the Escape key */
export function useEscape(open, onClose) {
  useEffect(() => {
    if (!open) return;
    const h = e => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
}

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

/**
 * The one page header every screen uses: KIIT gradient banner, eyebrow, title,
 * subtitle, actions on the right and an optional row of glass stat tiles.
 */
export function PageBanner({ eyebrow, title, subtitle, icon: Icon, actions, stats, children, art = true }) {
  return (
    <motion.section className="relative overflow-hidden rounded-hero banner-bg animate-gradient text-white shadow-lift mb-6"
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle}>
      {/* decoration */}
      <div className="absolute inset-0 opacity-[0.13]" style={{ backgroundImage: 'radial-gradient(#fff 1px, transparent 1px)', backgroundSize: '18px 18px' }} />
      <div className="absolute -top-24 right-24 h-64 w-64 rounded-full bg-[#12A150]/40 blur-3xl" />
      <div className="absolute -bottom-28 -left-10 h-64 w-64 rounded-full bg-pink-400/25 blur-3xl" />
      {art && <img src="/kiit-logo.png" alt="" aria-hidden className="pointer-events-none select-none absolute -right-12 -bottom-16 h-72 w-72 opacity-[0.10] animate-spin-slow" />}
      {art && !actions && (
        <div className="hidden xl:block absolute right-44 top-20">
          <FloatTile icon={Bell} className="-translate-x-28 -translate-y-10" delay="0s" />
          <FloatTile icon={CalendarDays} className="translate-x-0 -translate-y-14" delay="1.2s" />
          <FloatTile icon={MapPin} className="-translate-x-12 translate-y-6" delay="2.4s" />
        </div>
      )}

      <div className="relative p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            {eyebrow && (
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/20 backdrop-blur px-3 h-7 text-[11px] font-semibold uppercase tracking-wider">
                {Icon && <Icon className="h-3.5 w-3.5" />}{eyebrow}
              </div>
            )}
            <h1 className="mt-3 text-[26px] sm:text-[34px] leading-tight font-extrabold tracking-tight">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm sm:text-[15px] text-white/80">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {children && <div className="mt-4">{children}</div>}
        {stats?.length > 0 && (
          <motion.div className={clsx('mt-5 grid gap-2.5', stats.length >= 4 ? 'grid-cols-2 lg:grid-cols-4' : stats.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}
            variants={stagger.container} initial="hidden" animate="show">
            {stats.map(s => (
              <motion.div key={s.label} variants={stagger.item} className="rounded-2xl bg-white/12 border border-white/20 backdrop-blur-md px-3.5 py-3 flex items-center gap-3 min-w-0" style={{ background: 'rgb(255 255 255 / 0.12)' }}>
                {s.icon && <div className="h-9 w-9 shrink-0 rounded-xl bg-white/20 grid place-items-center"><s.icon className="h-[18px] w-[18px]" /></div>}
                <div className="min-w-0">
                  <div className="font-display text-xl sm:text-2xl font-extrabold leading-none truncate">
                    {typeof s.value === 'number' ? <AnimatedNumber value={s.value} /> : s.value}{s.suffix && <span className="text-sm font-bold text-white/70">{s.suffix}</span>}
                  </div>
                  <div className="text-[11px] text-white/75 font-medium mt-1 truncate">{s.label}</div>
                </div>
              </motion.div>
            ))}
          </motion.div>
        )}
      </div>
    </motion.section>
  );
}

function FloatTile({ icon: Icon, className, delay }) {
  return (
    <div className={clsx('absolute', className)}>
      <div className="h-14 w-14 rounded-2xl bg-white/15 border border-white/25 backdrop-blur-md grid place-items-center shadow-xl animate-float" style={{ animationDelay: delay }}>
        <Icon className="h-6 w-6" />
      </div>
    </div>
  );
}

/** Older name, kept so every page renders the same banner */
export function PageHeader({ right, ...props }) {
  return <PageBanner actions={right} {...props} />;
}

/** Card with the standard header row used across pages */
export function Panel({ icon: Icon, title, right, children, className, tone = 'text-primary', bodyClass }) {
  return (
    <section className={clsx('card !rounded-2xl overflow-hidden', className)}>
      {title && (
        <div className="flex items-center justify-between gap-2 px-4 h-14 border-b border-line">
          <div className="flex items-center gap-2 min-w-0">{Icon && <Icon className={clsx('h-4 w-4 shrink-0', tone)} />}<h3 className="font-display font-bold truncate">{title}</h3></div>
          {right}
        </div>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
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

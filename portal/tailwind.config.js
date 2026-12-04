/** Colours are CSS variables (RGB triplets) so light / dark / presentation themes swap at runtime */
const v = name => `rgb(var(--${name}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: v('bg'), surface: v('surface'), 'surface-2': v('surface-2'), line: v('line'),
        ink: v('ink'), 'ink-2': v('ink-2'), 'ink-3': v('ink-3'),
        primary: v('primary'), violet: v('violet'), kiit: v('kiit'),
        live: v('live'), cancelled: v('cancelled'), rescheduled: v('rescheduled'), room: v('room'),
        extra: v('extra'), done: v('done'), scheduled: v('scheduled'), late: v('late')
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans Variable"', '"Inter Variable"', 'system-ui', 'sans-serif']
      },
      borderRadius: { card: '14px', hero: '20px' },
      boxShadow: {
        card: '0 1px 2px rgb(15 23 42 / 0.04), 0 4px 16px -4px rgb(15 23 42 / 0.08)',
        lift: '0 2px 4px rgb(15 23 42 / 0.05), 0 16px 40px -12px rgb(79 70 229 / 0.28)',
        glow: '0 0 0 4px rgb(var(--primary) / 0.15)'
      },
      keyframes: {
        ring: { '0%,100%': { transform: 'rotate(0)' }, '15%': { transform: 'rotate(14deg)' }, '30%': { transform: 'rotate(-12deg)' }, '45%': { transform: 'rotate(8deg)' }, '60%': { transform: 'rotate(-6deg)' }, '75%': { transform: 'rotate(3deg)' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        float: { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-8px)' } },
        gradient: { '0%,100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
        marquee: { '0%': { transform: 'translateX(0)' }, '100%': { transform: 'translateX(-50%)' } }
      },
      animation: {
        ring: 'ring 0.9s ease-in-out',
        shimmer: 'shimmer 1.6s infinite',
        float: 'float 6s ease-in-out infinite',
        gradient: 'gradient 12s ease infinite',
        'spin-slow': 'spin 60s linear infinite',
        marquee: 'marquee 45s linear infinite'
      }
    }
  },
  plugins: []
};

import { motion, useReducedMotion } from 'framer-motion';

const COLORS = ['bg-primary', 'bg-secondary', 'bg-accent', 'bg-chart-4', 'bg-chart-2'];

/** Lightweight CSS confetti for a completed session. No extra dependency. */
export function Confetti({ pieces = 26 }: { pieces?: number }) {
  const reducedMotion = useReducedMotion();
  if (reducedMotion) return null;

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
      {Array.from({ length: pieces }, (_, index) => {
        const left = (index * 37) % 100;
        const delay = (index % 7) * 0.08;
        const duration = 2.1 + (index % 5) * 0.22;
        const size = index % 3 === 0 ? 7 : index % 3 === 1 ? 5 : 9;
        return (
          <motion.span
            key={index}
            className={`absolute top-0 rounded-[2px] ${COLORS[index % COLORS.length]}`}
            style={{ left: `${left}%`, width: size, height: size * 1.6 }}
            initial={{ y: -24, opacity: 0, rotate: 0 }}
            animate={{ y: 420, opacity: [0, 1, 1, 0], rotate: 240 + (index % 4) * 120 }}
            transition={{ duration, delay, ease: 'easeIn' }}
          />
        );
      })}
    </div>
  );
}

import type { Transition } from 'framer-motion';

/**
 * Shared spring presets for every Framer Motion transition in the app.
 * Keeping them here means cross-fades, settles and step changes feel like one
 * motion language instead of one-off durations.
 */
export const SPRINGS = {
  /** Quick, tightly damped response for swaps and cross-fades. */
  snappy: { type: 'spring', stiffness: 520, damping: 34, mass: 0.7 },
  /** Visible overshoot for small arrivals and celebrations. */
  bouncy: { type: 'spring', stiffness: 470, damping: 22, mass: 0.85 },
  /** Slow, soft settle for larger layout-sized elements. */
  gentle: { type: 'spring', stiffness: 190, damping: 26, mass: 1 },
} as const satisfies Record<'snappy' | 'bouncy' | 'gentle', Transition>;

export type SpringPreset = keyof typeof SPRINGS;

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

/** CSS-style cubic-bezier easing for the few rAF-owned timelines. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const sampleX = (t: number) => ((1 - 3 * x2 + 3 * x1) * t + (3 * x2 - 6 * x1)) * t * t + 3 * x1 * t;
  const sampleY = (t: number) => ((1 - 3 * y2 + 3 * y1) * t + (3 * y2 - 6 * y1)) * t * t + 3 * y1 * t;
  const slopeX = (t: number) => 3 * (1 - 3 * x2 + 3 * x1) * t * t + 2 * (3 * x2 - 6 * x1) * t + 3 * x1;
  return (x: number): number => {
    const target = clamp01(x);
    if (target <= 0) return 0;
    if (target >= 1) return 1;
    let t = target;
    for (let i = 0; i < 8; i += 1) {
      const dx = sampleX(t) - target;
      if (Math.abs(dx) < 1e-5) break;
      const slope = slopeX(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= dx / slope;
    }
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 16 && Math.abs(sampleX(t) - target) > 1e-5; i += 1) {
      if (sampleX(t) < target) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sampleY(t);
  };
}

/** Slight overshoot, used by the login splash entrance driven on one rAF clock. */
export function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = clamp01(t) - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

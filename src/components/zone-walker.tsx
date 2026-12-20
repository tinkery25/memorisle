import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { RedPanda } from '@/components/red-panda';

export type WalkPoint = { x: number; y: number };

type Phase = 'wait' | 'board' | 'walk' | 'hop' | 'settle';

/** How long the panda sits in view before it sets off, so the walk is witnessed. */
const HOLD_MS = 1200;
const BOARD_MS = 360;
/** After the pause: board hop + walk (up to 3.6s) + perch hop + settle. */
export const WALKER_SAFETY_MS = 11000;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * Samples the same cubic the dotted trail uses, so the panda follows the drawn
 * path rather than cutting across the island. Coordinates are in the trail's
 * own space and are converted to pixels by the caller.
 */
export function sampleTrailSegment(from: WalkPoint, to: WalkPoint, steps = 26): WalkPoint[] {
  const mid = (from.x + to.x) / 2;
  const controlOne = { x: mid, y: from.y };
  const controlTwo = { x: mid, y: to.y };
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps;
    const inverse = 1 - t;
    const a = inverse * inverse * inverse;
    const b = 3 * inverse * inverse * t;
    const c = 3 * inverse * t * t;
    const d = t * t * t;
    return {
      x: a * from.x + b * controlOne.x + c * controlTwo.x + d * to.x,
      y: a * from.y + b * controlOne.y + c * controlTwo.y + d * to.y,
    };
  });
}

/**
 * The panda crossing the island map. It walks the drawn trail with a jaunty
 * bob, hops up onto the next stop, then the resting marker takes over from the
 * exact same spot so there is no jump at the end.
 */
export function ZoneWalker({
  samples,
  perch,
  startPerch,
  onDone,
}: {
  samples: WalkPoint[];
  /** Final resting spot, usually the shoulder of the destination badge. */
  perch?: WalkPoint;
  /**
   * Where the panda waits in view before setting off (the shoulder of the
   * completed badge). Without it the panda waits on the first trail sample.
   */
  startPerch?: WalkPoint;
  onDone: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<Phase>('wait');
  const finished = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onDoneRef.current();
  }, []);

  const walkable = !reducedMotion && samples.length > 1;
  const start = samples[0] ?? { x: 0, y: 0 };
  const initial = startPerch ?? start;
  const posX = useMotionValue(initial.x);
  const posY = useMotionValue(initial.y);

  useEffect(() => {
    if (!walkable) {
      finish();
      return undefined;
    }
    // Stay visible on the completed stop for a beat before moving. With a
    // startPerch the panda first hops down onto the trail ('board').
    const timer = window.setTimeout(() => setPhase(startPerch ? 'board' : 'walk'), HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [walkable, finish, startPerch]);

  useEffect(() => {
    if (phase !== 'settle') return undefined;
    const timer = window.setTimeout(finish, 520);
    return () => window.clearTimeout(timer);
  }, [phase, finish]);

  // Board, walk and hop positions are stepped per frame instead of through
  // keyframe interpolation: the path can have 25 samples, and the trail stays
  // visible even when one axis never changes (the mobile stack is a line).
  useEffect(() => {
    if (phase !== 'board' && phase !== 'walk' && phase !== 'hop') return undefined;
    const end = samples[samples.length - 1];
    if (!end || samples.length < 2) {
      setPhase('settle');
      return undefined;
    }
    const distance = samples.reduce(
      (total, point, index) =>
        index === 0
          ? 0
          : total + Math.hypot(point.x - samples[index - 1].x, point.y - samples[index - 1].y),
      0,
    );
    // Gait-paced: ~38px/s at this size, so footfalls roughly match ground
    // speed instead of skating. Capped so long trails stay snappy.
    const walkDuration = clamp(distance / 38, 2.4, 6.0) * 1000;
    const lastIndex = samples.length - 1;
    let raf = 0;
    let startedAt: number | null = null;

    const tick = (now: number) => {
      if (startedAt === null) startedAt = now;
      const elapsed = now - startedAt;

      if (phase === 'board') {
        // Hop from the shoulder of the completed badge down onto the trail.
        if (!startPerch) {
          setPhase('walk');
          return;
        }
        const t = Math.min(1, elapsed / BOARD_MS);
        const eased = 1 - (1 - t) ** 3;
        const target = samples[0];
        const midX = (startPerch.x + target.x) / 2;
        const midY = Math.min(startPerch.y, target.y) - 22;
        const inverse = 1 - eased;
        posX.set(inverse * inverse * startPerch.x + 2 * inverse * eased * midX + eased * eased * target.x);
        posY.set(inverse * inverse * startPerch.y + 2 * inverse * eased * midY + eased * eased * target.y);
        if (t >= 1) {
          setPhase('walk');
          return;
        }
      } else if (phase === 'walk') {
        const t = Math.min(1, elapsed / walkDuration);
        const scaled = t * lastIndex;
        const index = Math.min(lastIndex - 1, Math.floor(scaled));
        const fraction = scaled - index;
        const from = samples[index];
        const to = samples[index + 1];
        posX.set(from.x + (to.x - from.x) * fraction);
        posY.set(from.y + (to.y - from.y) * fraction);
        if (t >= 1) {
          setPhase(perch ? 'hop' : 'settle');
          return;
        }
      } else if (perch) {
        const t = Math.min(1, elapsed / 460);
        const eased = 1 - (1 - t) ** 3;
        const midX = (end.x + perch.x) / 2;
        const midY = Math.min(end.y, perch.y) - 16;
        const inverse = 1 - eased;
        posX.set(inverse * inverse * end.x + 2 * inverse * eased * midX + eased * eased * perch.x);
        posY.set(inverse * inverse * end.y + 2 * inverse * eased * midY + eased * eased * perch.y);
        if (t >= 1) {
          setPhase('settle');
          return;
        }
      } else {
        setPhase('settle');
        return;
      }
      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [phase, perch, startPerch, posX, posY, samples]);

  if (!walkable) return null;

  // The explorer art faces right; mirror him when this stretch of trail
  // runs leftwards so he always walks towards where he is going.
  const facingLeft = (samples[samples.length - 1]?.x ?? 0) < (samples[0]?.x ?? 0);

  return (
    <motion.div
      aria-hidden
      data-testid="zone-walker"
      data-phase={phase}
      className="pointer-events-none absolute z-20"
      style={{
        left: posX,
        top: posY,
        translateX: '-50%',
        translateY: '-100%',
      }}
    >
      <motion.div
        animate={
          phase === 'hop' || phase === 'board'
            ? { rotate: [-9, 7, 0], scale: [1, 1.12, 1] }
            : { rotate: 0, scale: 1 }
        }
        transition={
          phase === 'hop' || phase === 'board'
            ? { duration: phase === 'board' ? 0.36 : 0.46, times: [0, 0.55, 1], ease: 'easeOut' }
            : { duration: 0.2 }
        }
      >
        <motion.div
          animate={
            phase === 'walk'
              ? { y: [0, -7, 0], rotate: [-4, 4, -4] }
              : phase === 'settle'
                ? { y: [0, -6, 0], rotate: [-3, 3, 0] }
                : { y: 0, rotate: 0 }
          }
          transition={
            phase === 'walk'
              ? { duration: 0.6, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0.5, ease: 'easeOut' }
          }
        >
          <div
            style={{
              transform: facingLeft ? 'scaleX(-1)' : 'none',
              transition: 'transform 350ms ease',
            }}
          >
            <RedPanda
              pose={phase === 'walk' ? 'explorer' : 'welcome'}
              className="h-12 w-auto drop-shadow-[0_3px_0_rgba(35,65,78,0.16)]"
            />
          </div>
        </motion.div>
      </motion.div>

      {phase === 'walk' && (
        <span className="pointer-events-none absolute bottom-0 left-1/2 h-1.5 w-6 -translate-x-1/2">
          <motion.span
            className="absolute bottom-0 left-1 size-1.5 rounded-full bg-foreground/15"
            animate={{ x: [-6, 4], opacity: [0.5, 0], scale: [0.7, 1.5] }}
            transition={{ duration: 0.5, repeat: Infinity, ease: 'easeOut' }}
          />
          <motion.span
            className="absolute bottom-0 right-1 size-1.5 rounded-full bg-foreground/15"
            animate={{ x: [6, -4], opacity: [0.45, 0], scale: [0.7, 1.4] }}
            transition={{ duration: 0.6, repeat: Infinity, ease: 'easeOut', delay: 0.12 }}
          />
        </span>
      )}

      {phase === 'settle' && (
        <span className="pointer-events-none absolute inset-0">
          {[0, 1, 2, 3].map((index) => (
            <motion.span
              key={index}
              className="absolute left-1/2 top-1/3 size-1 rounded-full bg-secondary"
              initial={{ x: 0, y: 0, opacity: 1 }}
              animate={{
                x: Math.cos((index / 4) * Math.PI * 2) * 22,
                y: Math.sin((index / 4) * Math.PI * 2) * 18 - 8,
                opacity: 0,
                scale: [1, 1.4],
              }}
              transition={{ duration: 0.5, ease: 'easeOut' }}
            />
          ))}
        </span>
      )}
    </motion.div>
  );
}

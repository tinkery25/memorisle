import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { RedPanda } from '@/components/red-panda';
import { ExplorerCanvas, type ExplorerCanvasHandle } from '@/components/explorer';
import { EXPLORER_CANVAS, type GallopSegment } from '@/lib/explorer-engine';
import { SPRINGS, clamp01, lerp } from '@/lib/motion';

export type WalkPoint = { x: number; y: number };

type Phase = 'wait' | 'board' | 'walk' | 'hop' | 'settle';
type ActorPose = 'run' | 'welcome' | 'celebrate';

/** How long the panda sits in view before it sets off, so the walk is witnessed. */
const HOLD_MS = 1200;
const BOARD_MS = 360;
const HOP_MS = 460;
const SETTLE_MS = 520;
/** Horizontal trails: gallop speed in CSS px/s at h-12. */
const WALK_SPEED = 48;
/** Vertical trails: hop-speed in CSS px/s (arcs between landings). */
const HOP_TRAVEL_SPEED = 85;
const ACTOR_HEIGHT = 48; // h-12
const DUST_PERIODS = [0.5, 0.6] as const;
/** After the pause: board hop + travel (up to 5.2s) + perch hop + settle. */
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

function smoothstep(t: number): number {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
}

type PathGeometry = {
  cumulative: number[];
  pathLength: number;
  /** True when most of the trail runs vertically (mobile stack, row jumps). */
  vertical: boolean;
  facing: GallopSegment;
  tangent: { x: number; y: number };
};

function measurePath(samples: WalkPoint[]): PathGeometry {
  const cumulative = [0];
  let verticalLength = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const dx = samples[i].x - samples[i - 1].x;
    const dy = samples[i].y - samples[i - 1].y;
    const len = Math.hypot(dx, dy);
    cumulative.push(cumulative[i - 1] + len);
    if (Math.abs(dy) > Math.abs(dx)) verticalLength += len;
  }
  const pathLength = cumulative[cumulative.length - 1] ?? 0;
  const dx = (samples[samples.length - 1]?.x ?? 0) - (samples[0]?.x ?? 0);
  const dy = (samples[samples.length - 1]?.y ?? 0) - (samples[0]?.y ?? 0);
  const span = Math.hypot(dx, dy) || 1;
  return {
    cumulative,
    pathLength,
    vertical: pathLength > 0 && verticalLength / pathLength > 0.5,
    facing: dx < -6 ? 'left' : 'right',
    tangent: { x: dx / span, y: dy / span },
  };
}

function pointAtDistance(samples: WalkPoint[], cumulative: number[], distance: number): WalkPoint {
  const total = cumulative[cumulative.length - 1] ?? 0;
  const target = clamp(distance, 0, total);
  let index = 0;
  while (index < samples.length - 2 && cumulative[index + 1] < target) index += 1;
  const segLength = Math.max(1e-6, cumulative[index + 1] - cumulative[index]);
  const fraction = clamp01((target - cumulative[index]) / segLength);
  const from = samples[index];
  const to = samples[index + 1];
  return { x: lerp(from.x, to.x, fraction), y: lerp(from.y, to.y, fraction) };
}

/**
 * The panda crossing the island map as ONE mounted actor with three
 * cross-faded pose layers (gallop canvas, welcome Lottie, celebration Lottie)
 * — no art is unmounted or hard-swapped mid-walk.
 *
 * Horizontal trails: the drawn gallop clip runs at a gait-paced speed with
 * frames chosen from distance on the same rAF tick that moves the actor.
 * Vertical trails (the mobile stack and row jumps on the board): instead of
 * galloping sideways, Pippin hops in springy arcs from landing to landing
 * using the welcome pose, then cross-fades to the celebration pose as the
 * resting marker takes over. Dust puffs always travel along the path tangent
 * and are driven by the same rAF (no separate particle clocks).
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

  const actorRef = useRef<HTMLDivElement>(null);
  const arcRef = useRef<HTMLDivElement>(null);
  const dustRefs = useRef<Array<HTMLSpanElement | null>>([null, null]);
  const painterRef = useRef<ExplorerCanvasHandle>(null);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onDoneRef.current();
  }, []);

  const walkable = !reducedMotion && samples.length > 1;
  const start = samples[0] ?? { x: 0, y: 0 };
  const initial = startPerch ?? start;
  const geometry = useMemo(() => measurePath(samples), [samples]);
  const { cumulative, pathLength, vertical, facing, tangent } = geometry;

  const travelSeconds = vertical
    ? clamp(pathLength / HOP_TRAVEL_SPEED, 1.2, 3.6)
    : clamp(pathLength / WALK_SPEED, 1.8, 5.2);
  const hopCount = clamp(Math.round(pathLength / 78), 2, 4);

  /** Which face of the single actor is visible in each phase. */
  const pose: ActorPose =
    phase === 'settle' ? 'celebrate' : phase === 'walk' && !vertical ? 'run' : 'welcome';

  useEffect(() => {
    if (!walkable) {
      finish();
      return undefined;
    }
    const timer = window.setTimeout(() => setPhase(startPerch ? 'board' : 'walk'), HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [walkable, finish, startPerch]);

  useEffect(() => {
    if (phase !== 'settle') return undefined;
    const timer = window.setTimeout(finish, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [phase, finish]);

  // Hide the rAF-owned dust/arc transforms the moment travel stops.
  useEffect(() => {
    if (phase === 'walk') return;
    for (const node of dustRefs.current) {
      if (node) node.style.opacity = '0';
    }
    if (arcRef.current) arcRef.current.style.transform = '';
  }, [phase]);

  // Keep the actor parked correctly before the first animation frame.
  useEffect(() => {
    if (!walkable || !actorRef.current) return;
    actorRef.current.style.left = `${initial.x}px`;
    actorRef.current.style.top = `${initial.y}px`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkable, initial.x, initial.y]);

  useEffect(() => {
    if (phase !== 'board' && phase !== 'walk' && phase !== 'hop') return undefined;
    const end = samples[samples.length - 1];
    const origin = samples[0];
    if (!end || !origin || samples.length < 2) {
      setPhase('settle');
      return undefined;
    }

    const actor = actorRef.current;
    const hop = arcRef.current;
    const logicalPerCss = EXPLORER_CANVAS.h / ACTOR_HEIGHT;
    const travelMs = travelSeconds * 1000;
    let raf = 0;
    let startedAt: number | null = null;

    const applyDust = (elapsed: number, active: boolean, moveX: number, moveY: number) => {
      for (let i = 0; i < 2; i += 1) {
        const node = dustRefs.current[i];
        if (!node) continue;
        if (!active) {
          node.style.opacity = '0';
          continue;
        }
        const period = DUST_PERIODS[i] * 1000;
        const local = (elapsed % period) / period;
        // Two puffs drift to either side along the path tangent, mirrored
        // around the landing point, fading as they expand.
        const distance = i === 0 ? lerp(-6, 4, local) : lerp(6, -4, local);
        const side = i === 0 ? 1 : -1;
        const x = moveX * distance + moveY * side * 1.2;
        const y = moveY * distance + moveX * side * 1.2;
        node.style.opacity = ((i === 0 ? 0.5 : 0.45) * (1 - local)).toFixed(3);
        node.style.transform = `translate(-50%, -50%) translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${(i === 0 ? lerp(0.7, 1.5, local) : lerp(0.7, 1.4, local)).toFixed(3)})`;
      }
    };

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
        const x = inverse * inverse * startPerch.x + 2 * inverse * eased * midX + eased * eased * target.x;
        const y = inverse * inverse * startPerch.y + 2 * inverse * eased * midY + eased * eased * target.y;
        if (actor) {
          actor.style.left = `${x}px`;
          actor.style.top = `${y}px`;
        }
        applyDust(elapsed, false, tangent.x, tangent.y);
        if (t >= 1) {
          setPhase('walk');
          return;
        }
      } else if (phase === 'walk') {
        const t = Math.min(1, elapsed / travelMs);
        let x: number;
        let y: number;
        if (vertical) {
          // Hop-travel: arc between landings along the vertical trail.
          const hopPosition = Math.min(hopCount - 1e-6, t * hopCount);
          const hopIndex = Math.floor(hopPosition);
          const local = hopPosition - hopIndex;
          const eased = smoothstep(local);
          const point = pointAtDistance(samples, cumulative, ((hopIndex + eased) / hopCount) * pathLength);
          const arc = Math.sin(Math.PI * local);
          const side = hopIndex % 2 === 0 ? 1 : -1;
          x = point.x + -tangent.y * side * 18 * arc;
          y = point.y + tangent.x * side * 18 * arc;
          if (hop) {
            const tilt = side * 11 * arc;
            const stretch = 1 + 0.07 * arc;
            const narrow = 1 - 0.045 * arc;
            hop.style.transform = `rotate(${tilt.toFixed(2)}deg) scale(${narrow.toFixed(3)}, ${stretch.toFixed(3)})`;
          }
        } else {
          const point = pointAtDistance(samples, cumulative, t * pathLength);
          x = point.x;
          y = point.y;
          painterRef.current?.paintDistance(facing, t * pathLength * logicalPerCss);
          if (hop) hop.style.transform = '';
        }
        if (actor) {
          actor.style.left = `${x}px`;
          actor.style.top = `${y}px`;
        }
        applyDust(elapsed, true, tangent.x, tangent.y);
        if (t >= 1) {
          if (hop) hop.style.transform = '';
          setPhase(perch ? 'hop' : 'settle');
          return;
        }
      } else if (perch) {
        const t = Math.min(1, elapsed / HOP_MS);
        const eased = 1 - (1 - t) ** 3;
        const midX = (end.x + perch.x) / 2;
        const midY = Math.min(end.y, perch.y) - 16;
        const inverse = 1 - eased;
        const x = inverse * inverse * end.x + 2 * inverse * eased * midX + eased * eased * perch.x;
        const y = inverse * inverse * end.y + 2 * inverse * eased * midY + eased * eased * perch.y;
        if (actor) {
          actor.style.left = `${x}px`;
          actor.style.top = `${y}px`;
        }
        applyDust(elapsed, false, tangent.x, tangent.y);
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
  }, [phase, perch, startPerch, samples, cumulative, pathLength, vertical, facing, tangent, travelSeconds, hopCount]);

  if (!walkable) return null;

  const hopping = phase === 'hop' || phase === 'board';

  return (
    <div
      ref={actorRef}
      aria-hidden
      data-testid="zone-walker"
      data-phase={phase}
      data-travel={vertical ? 'hop' : 'gait'}
      data-pose={pose}
      className="pointer-events-none absolute z-20 h-12 w-28 will-change-transform"
      style={{
        left: initial.x,
        top: initial.y,
        transform: 'translate(-50%, -90%)',
      }}
    >
      <motion.div
        className="relative h-full w-full"
        initial={false}
        animate={hopping ? { rotate: 6, scale: 1.07 } : { rotate: 0, scale: 1 }}
        transition={SPRINGS.bouncy}
      >
        <div ref={arcRef} className="relative h-full w-full">
          {/* Explorer canvas: only painted by the travel rAF (no own clock). */}
          <motion.div
            data-walker-layer="run"
            className="absolute inset-0"
            initial={false}
            animate={{ opacity: pose === 'run' ? 1 : 0, scale: pose === 'run' ? 1 : 0.95 }}
            transition={SPRINGS.snappy}
          >
            <ExplorerCanvas
              ref={painterRef}
              segments={['right', 'left']}
              className="absolute left-1/2 top-0 h-12 w-auto -translate-x-1/2 drop-shadow-[0_3px_0_rgba(35,65,78,0.16)]"
            />
          </motion.div>

          {/* Welcome / hop / travel pose, mounted once and paused when hidden. */}
          <motion.div
            data-walker-layer="welcome"
            className="pointer-events-none absolute inset-0"
            initial={false}
            animate={{ opacity: pose === 'welcome' ? 1 : 0, scale: pose === 'welcome' ? 1 : 0.93 }}
            transition={SPRINGS.snappy}
          >
            <RedPanda
              pose="welcome"
              active={pose === 'welcome'}
              className="absolute bottom-[10%] left-1/2 h-12 w-auto -translate-x-1/2 drop-shadow-[0_3px_0_rgba(35,65,78,0.16)]"
            />
          </motion.div>

          {/* Arrival celebration pose, mounted once and paused when hidden. */}
          <motion.div
            data-walker-layer="celebrate"
            className="pointer-events-none absolute inset-0"
            initial={false}
            animate={{ opacity: pose === 'celebrate' ? 1 : 0, scale: pose === 'celebrate' ? 1 : 0.9 }}
            transition={SPRINGS.bouncy}
          >
            <RedPanda
              pose="celebration"
              active={pose === 'celebrate'}
              className="absolute bottom-[10%] left-1/2 h-12 w-auto -translate-x-1/2 drop-shadow-[0_3px_0_rgba(35,65,78,0.16)]"
            />
          </motion.div>
        </div>
      </motion.div>

      {/* Dust: driven by the same rAF as travel, aligned to the path tangent. */}
      {[0, 1].map((index) => (
        <span
          key={index}
          ref={(node) => {
            dustRefs.current[index] = node;
          }}
          className="pointer-events-none absolute left-1/2 top-[90%] size-1.5 rounded-full bg-foreground/15 opacity-0"
        />
      ))}

      {phase === 'settle' && (
        <span className="pointer-events-none absolute inset-0">
          {[0, 1, 2, 3].map((index) => (
            <motion.span
              key={index}
              className="absolute left-1/2 top-1/3 size-1 rounded-full bg-secondary"
              initial={{ x: 0, y: 0, opacity: 0.9, scale: 0.6 }}
              animate={{
                x: Math.cos((index / 4) * Math.PI * 2) * 22,
                y: Math.sin((index / 4) * Math.PI * 2) * 18 - 8,
                opacity: 0,
                scale: 1.2,
              }}
              transition={{
                x: SPRINGS.gentle,
                y: SPRINGS.gentle,
                scale: SPRINGS.gentle,
                opacity: { duration: 0.45, ease: 'easeOut' },
              }}
            />
          ))}
        </span>
      )}
    </div>
  );
}

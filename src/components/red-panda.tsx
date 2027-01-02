import { ExplorerIdle, ExplorerLoop } from '@/components/explorer';
import { PoseSprite } from '@/components/pose-sprite';
import { getPoseAtlas } from '@/lib/pose-atlas';

/**
 * Pippin the red panda — the Memorisle mascot from the character sheet
 * (public/pippin/*.webp, cut out of the approved illustration at
 * #E85A2D / #FFF6E6 / #2C1B18 / #F6B325 / #1E5C46).
 *
 * Pose atlases (public/pippin/poses/*.webp, built by `npm run atlas:pippin`)
 * are shared-anchor WebP frame sheets drawn on one <canvas> by PoseSprite and
 * the shared rAF ticker: idle, welcome, study, streak, celebration, lightbulb,
 * reassure and tired. The explorer is a frame-accurate gallop/turn rig cut
 * from the approved reference animation: three WebP atlases (gallop-right,
 * turn, gallop-left) drawn on a single <canvas> by one requestAnimationFrame
 * clock that owns both travel and frame choice (src/lib/explorer-engine.ts).
 * `RedPanda pose="explorer"` gallops in place; `motion="turn"` / `ExplorerTurn`
 * runs the full out-and-back route. The static poster shows while atlases
 * decode and whenever reduced motion is preferred.
 */

export type PandaPose =
  | 'idle'
  | 'welcome'
  | 'explorer'
  | 'study'
  | 'streak'
  | 'celebration'
  | 'lightbulb'
  | 'reassure'
  | 'tired';

/**
 * Legacy/derived aliases kept for existing call sites and content.
 * `rest` -> welcome, `walk` -> explorer, `dance` -> celebration,
 * `lost` -> tired.
 */
export type RedPandaPose = PandaPose | 'rest' | 'walk' | 'dance' | 'lost';

const POSE_ART: Record<RedPandaPose, PandaPose> = {
  idle: 'idle',
  welcome: 'welcome',
  rest: 'welcome',
  explorer: 'explorer',
  walk: 'explorer',
  study: 'study',
  streak: 'streak',
  celebration: 'celebration',
  dance: 'celebration',
  lightbulb: 'lightbulb',
  reassure: 'reassure',
  tired: 'tired',
  lost: 'tired',
};

const POSE_ALT: Record<PandaPose, string> = {
  idle: 'Pippin the red panda standing by',
  welcome: 'Pippin the red panda waving hello',
  explorer: 'Pippin the red panda exploring',
  study: 'Pippin the red panda studying',
  streak: 'Pippin the red panda on a streak',
  celebration: 'Pippin the red panda celebrating',
  lightbulb: 'Pippin the red panda with a lightbulb idea',
  reassure: 'Pippin the red panda giving a gentle shrug',
  tired: 'Pippin the red panda tired, asleep on books',
};

export function RedPanda({
  pose = 'welcome',
  className = '',
  label,
  motion,
  speed = 1,
  active = true,
  onDone,
  replayEveryMs,
  replaySignal,
}: {
  pose?: RedPandaPose;
  className?: string;
  label?: string;
  /** Explorer only: 'turn' runs the out-and-back gallop/turn route in place of the gallery loop. */
  motion?: 'walk' | 'turn';
  /** Playback-rate multiplier for the animation. */
  speed?: number;
  /** Pause/resume a mounted pose without destroying or refetching it. */
  active?: boolean;
  /** Once atlas poses: called after the final frame's full duration (holds last frame). */
  onDone?: () => void;
  /** Once atlas poses: replay from frame 0 after this delay while visible (5s on the landing CTA). */
  replayEveryMs?: number;
  /** Once atlas poses: increment to replay immediately on tap/click while visible. */
  replaySignal?: number;
}) {
  const art = POSE_ART[pose];
  const atlas = getPoseAtlas(art);
  const text = label ?? POSE_ALT[art];

  if (art === 'explorer') {
    // The explorer canvas renders its own poster until the atlas is decoded;
    // reduced motion swaps to the static poster inside the same components.
    return motion === 'turn' ? (
      <ExplorerLoop className={className} label={label} speedScale={speed} />
    ) : (
      <ExplorerIdle className={className} label={label} speedScale={speed} />
    );
  }

  if (!atlas) return null;

  // Atlases are shared-anchor WebP frame sheets; PoseSprite handles reduced
  // motion (poster frame), loop seam cross-fades, mode and onDone.
  return (
    <PoseSprite
      key={atlas.pose}
      atlas={atlas}
      className={className}
      label={label ? text : undefined}
      active={active}
      speed={speed}
      onDone={onDone}
      replayEveryMs={replayEveryMs}
      replaySignal={replaySignal}
    />
  );
}

/**
 * An explorer who gallops out along a route, brakes, turns around in place
 * (drawn turn clip, played once), and gallops back — travel and frame choice
 * share one requestAnimationFrame clock so feet never skate. The route is the
 * element's own box: centre the element where the panda should pivot and give
 * `travelCss` (one-way path in CSS px) and an optional `liftLogical` arc.
 */
export function ExplorerTurn({
  className = '',
  turnCycle,
  travelCss,
  liftLogical,
}: {
  /** Sizing classes for the explorer canvas (height + w-auto). */
  className?: string;
  /** Legacy: full out-and-back cycle duration, e.g. '4.8s'. */
  turnCycle?: string;
  /** One-way path length in CSS px at this rendered size. */
  travelCss?: number;
  /** Upward arc in logical px at the middle of the path. */
  liftLogical?: number;
}) {
  const seconds = turnCycle ? Number.parseFloat(turnCycle) : Number.NaN;
  const cycle = Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
  return <ExplorerLoop className={className} turnCycle={cycle} travelCss={travelCss} liftLogical={liftLogical} />;
}

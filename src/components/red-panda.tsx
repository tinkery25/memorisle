import { useEffect, useRef, useState } from 'react';
import { ExplorerIdle, ExplorerLoop } from '@/components/explorer';
import { PoseSprite } from '@/components/pose-sprite';
import { getPoseAtlas } from '@/lib/pose-atlas';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * Pippin the red panda — the Memorisle mascot from the character sheet
 * (public/pippin/*.webp, cut out of the approved illustration at
 * #E85A2D / #FFF6E6 / #2C1B18 / #F6B325 / #1E5C46).
 *
 * Pose atlases (public/pippin/poses/*.webp, built by `npm run atlas:pippin`)
 * are shared-anchor WebP frame sheets drawn on one <canvas> by PoseSprite and
 * the shared rAF ticker: idle, welcome, study, streak, celebration, lightbulb,
 * reassure and tired. The remaining non-explorer pose `encourage` (and the
 * legacy `cheer` alias) still plays a Lottie timeline
 * (public/pippin-lottie/encourage.json). The explorer is a frame-accurate
 * gallop/turn rig cut from the approved reference animation: three WebP
 * atlases (gallop-right, turn, gallop-left) drawn on a single <canvas> by one
 * requestAnimationFrame clock that owns both travel and frame choice
 * (src/lib/explorer-engine.ts). `RedPanda pose="explorer"` gallops in place;
 * `motion="turn"` / `ExplorerTurn` runs the full out-and-back route. The static
 * poster shows while atlases decode and whenever reduced motion is preferred.
 */

export type PandaPose =
  | 'idle'
  | 'welcome'
  | 'explorer'
  | 'study'
  | 'streak'
  | 'celebration'
  | 'lightbulb'
  | 'encourage'
  | 'reassure'
  | 'tired';

/**
 * Legacy/derived aliases kept for existing call sites and content.
 * `rest` -> welcome, `walk` -> explorer, `dance` -> celebration,
 * `cheer` -> encourage, `lost` -> tired.
 */
export type RedPandaPose = PandaPose | 'rest' | 'walk' | 'dance' | 'cheer' | 'lost';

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
  encourage: 'encourage',
  cheer: 'encourage',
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
  encourage: 'Pippin the red panda holding a keep going banner',
  reassure: 'Pippin the red panda giving a gentle shrug',
  tired: 'Pippin the red panda tired, asleep on books',
};

/** Native aspect (w/h) of each pose's Lottie composition (art + 6% margin). */
const POSE_ASPECT: Record<PandaPose, number> = {
  idle: 416 / 366,
  welcome: 520 / 535,
  explorer: 482 / 206, // explorer canvas aspect (see src/lib/explorer-atlas.ts)
  study: 531 / 533,
  streak: 625 / 562,
  celebration: 553 / 533,
  lightbulb: 542 / 549,
  encourage: 524 / 576,
  reassure: 355 / 312,
  tired: 634 / 515,
};

type LottieAnimation = {
  destroy: () => void;
  setSpeed: (speed: number) => void;
  play: () => void;
  pause: () => void;
};
type LottiePlayer = {
  loadAnimation: (params: {
    container: HTMLElement;
    renderer: string;
    loop: boolean;
    autoplay: boolean;
    path?: string;
    animationData?: unknown;
    rendererSettings?: { preserveAspectRatio?: string };
  }) => LottieAnimation;
};
let lottiePromise: Promise<LottiePlayer> | null = null;
function loadLottie(): Promise<LottiePlayer> {
  lottiePromise ??= import('lottie-web').then((mod) => {
    const candidate = mod as unknown as { default?: LottiePlayer };
    return candidate.default ?? (mod as unknown as LottiePlayer);
  });
  return lottiePromise;
}

/** Cache-bust key for the stable /pippin-lottie JSON URLs (bump on art/geometry changes). */
const LOTTIE_VERSION = '3';

export function RedPanda({
  pose = 'welcome',
  className = '',
  label,
  motion,
  speed = 1,
  active = true,
  onDone,
}: {
  pose?: RedPandaPose;
  className?: string;
  label?: string;
  /** Explorer only: 'turn' runs the out-and-back gallop/turn route in place of the gallery loop. */
  motion?: 'walk' | 'turn';
  /** Playback-rate multiplier for the animation. */
  speed?: number;
  /** Pause/resume a mounted Lottie pose without destroying or refetching it. */
  active?: boolean;
  /** Once atlas poses: called after the final frame's full duration (holds last frame). */
  onDone?: () => void;
}) {
  const art = POSE_ART[pose];
  const atlas = getPoseAtlas(art);
  const isAtlas = Boolean(atlas);
  const text = label ?? POSE_ALT[art];
  const reducedMotion = useReducedMotion();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const animationRef = useRef<LottieAnimation | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const [ready, setReady] = useState(false);
  const isExplorer = art === 'explorer';

  const lottiePath = `/pippin-lottie/${art}.json`;
  const stillSrc = `/pippin/${art}.webp`;

  useEffect(() => {
    if (isExplorer || isAtlas || reducedMotion || !hostRef.current) return undefined;
    let destroyed = false;
    let animation: LottieAnimation | null = null;
    setReady(false);
    void (async () => {
      try {
        const lottie = await loadLottie();
        // Fetch the JSON ourselves and hand over animationData: with `path`,
        // lottie-web prefixes asset URLs with the JSON's directory, which
        // breaks the absolute /pippin/... asset paths the JSONs declare.
        const data = await fetch(`${lottiePath}?v=${LOTTIE_VERSION}`).then((response) => {
          if (!response.ok) throw new Error(`lottie ${response.status}`);
          return response.json();
        });
        if (destroyed || !hostRef.current) return;
        const anim = lottie.loadAnimation({
          container: hostRef.current,
          renderer: 'svg',
          loop: true,
          autoplay: true,
          animationData: data,
          rendererSettings: { preserveAspectRatio: 'xMidYMid meet' },
        });
        animation = anim;
        animationRef.current = anim;
        anim.setSpeed(speed);
        if (!activeRef.current) anim.pause();
        setReady(true);
      } catch {
        // Keep the still image if the player chunk or JSON fails to load.
      }
    })();
    return () => {
      destroyed = true;
      if (animationRef.current === animation) animationRef.current = null;
      animation?.destroy();
    };
    // Keyed on the animation identity so pose/speed changes rebuild the
    // player instead of leaving a blank container.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isExplorer, isAtlas, reducedMotion, lottiePath, speed]);

  // Pause hidden poses in a cross-fade instead of restarting them: play()
  // resumes from the current frame, and the animation is never rebuilt.
  useEffect(() => {
    if (isExplorer || isAtlas || reducedMotion) return;
    const animation = animationRef.current;
    if (!animation) return;
    if (active) animation.play();
    else animation.pause();
  }, [active, isExplorer, isAtlas, reducedMotion, ready]);

  if (isExplorer) {
    // The explorer canvas renders its own poster until the atlas is decoded;
    // reduced motion swaps to the static poster inside the same components.
    return motion === 'turn' ? (
      <ExplorerLoop className={className} label={label} speedScale={speed} />
    ) : (
      <ExplorerIdle className={className} label={label} speedScale={speed} />
    );
  }

  if (atlas) {
    // Atlases (every pose except explorer/encourage) are shared-anchor WebP
    // frame sheets; PoseSprite handles reduced motion (poster frame), loop
    // seam cross-fades, mode and onDone.
    return (
      <PoseSprite
        key={atlas.pose}
        atlas={atlas}
        className={className}
        label={label ? text : undefined}
        active={active}
        speed={speed}
        onDone={onDone}
      />
    );
  }

  if (reducedMotion) {
    return (
      <img
        src={stillSrc}
        alt={label ? text : ''}
        role={label ? 'img' : undefined}
        aria-hidden={label ? undefined : true}
        draggable={false}
        decoding="async"
        className={`panda panda--${art} select-none object-contain ${className}`}
      />
    );
  }

  return (
    <div
      className={`panda panda--${art} relative select-none ${className}`}
      style={{ aspectRatio: String(POSE_ASPECT[art]) }}
      role={label ? 'img' : undefined}
      aria-label={label ? text : undefined}
      aria-hidden={label ? undefined : true}
    >
      <div key={`${lottiePath}:${speed}`} ref={hostRef} className="h-full w-full" aria-hidden />
      {!ready && (
        <img
          src={stillSrc}
          alt=""
          aria-hidden
          draggable={false}
          decoding="async"
          className="absolute inset-0 h-full w-full object-contain"
        />
      )}
    </div>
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

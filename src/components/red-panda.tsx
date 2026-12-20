import { useEffect, useRef, useState } from 'react';

/**
 * Pippin the red panda — the Memorisle mascot from the character sheet
 * (public/pippin/*.webp, cut out of the approved illustration at
 * #E85A2D / #FFF6E6 / #2C1B18 / #F6B325 / #1E5C46).
 *
 * Motion follows the representation Duolingo ships: Bodymovin/Lottie JSON
 * timelines (public/pippin-lottie/*.json) played by lottie-web. Each pose
 * is an image layer with keyframed transform tracks sampled from the old
 * CSS loops; the explorer is an image-sequence walk cycle (four legs in
 * diagonal trot pairs) plus `explorer-turn`, a 6.4s timeline whose
 * turnaround is baked from synthesized squash/hop frames — he walks out,
 * turns around, and walks back inside one looping asset. The static WebP
 * shows while the player loads and whenever reduced motion is preferred.
 */

export type PandaPose =
  | 'welcome'
  | 'explorer'
  | 'study'
  | 'streak'
  | 'celebration'
  | 'lightbulb'
  | 'encourage'
  | 'tired';

export type RedPandaPose = PandaPose | 'rest' | 'walk' | 'dance' | 'cheer' | 'lost';

const POSE_ART: Record<RedPandaPose, PandaPose> = {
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
  tired: 'tired',
  lost: 'tired',
};

const POSE_ALT: Record<PandaPose, string> = {
  welcome: 'Pippin the red panda waving hello',
  explorer: 'Pippin the red panda exploring',
  study: 'Pippin the red panda studying',
  streak: 'Pippin the red panda on a streak',
  celebration: 'Pippin the red panda celebrating',
  lightbulb: 'Pippin the red panda with a lightbulb idea',
  encourage: 'Pippin the red panda holding a keep going banner',
  tired: 'Pippin the red panda tired, asleep on books',
};

/** Native aspect (w/h) of each pose's Lottie composition (art + 6% margin). */
const POSE_ASPECT: Record<PandaPose, number> = {
  welcome: 520 / 535,
  explorer: 336 / 251,
  study: 531 / 533,
  streak: 625 / 562,
  celebration: 553 / 533,
  lightbulb: 542 / 549,
  encourage: 524 / 576,
  tired: 634 / 515,
};

function useReducedMotion() {
  // Read the media query at render time (not module scope): a module-level
  // matchMedia call runs before the document is ready in some browsers and
  // wrongly reports reduced motion, leaving only the static fallback.
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  });
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return undefined;
    const onChange = () => setReducedMotion(query.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);
  return reducedMotion;
}

type LottiePlayer = {
  loadAnimation: (params: {
    container: HTMLElement;
    renderer: string;
    loop: boolean;
    autoplay: boolean;
    path?: string;
    animationData?: unknown;
    rendererSettings?: { preserveAspectRatio?: string };
  }) => { destroy: () => void; setSpeed: (speed: number) => void };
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
}: {
  pose?: RedPandaPose;
  className?: string;
  label?: string;
  /** Explorer only: 'turn' plays the walk-out/turn/walk-back timeline. */
  motion?: 'walk' | 'turn';
  /** Playback-rate multiplier for the Lottie timeline. */
  speed?: number;
}) {
  const art = POSE_ART[pose];
  const text = label ?? POSE_ALT[art];
  const reducedMotion = useReducedMotion();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);

  const lottiePath =
    art === 'explorer'
      ? motion === 'turn'
        ? '/pippin-lottie/explorer-turn.json'
        : '/pippin-lottie/explorer-walk.json'
      : `/pippin-lottie/${art}.json`;
  const stillSrc = art === 'explorer' ? '/pippin/explorer-static.webp' : `/pippin/${art}.webp`;

  useEffect(() => {
    if (reducedMotion || !hostRef.current) return undefined;
    let destroyed = false;
    let animation: { destroy: () => void; setSpeed: (speed: number) => void } | null = null;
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
        anim.setSpeed(speed);
        setReady(true);
      } catch {
        // Keep the still image if the player chunk or JSON fails to load.
      }
    })();
    return () => {
      destroyed = true;
      animation?.destroy();
    };
    // Keyed on the animation identity so pose/speed changes rebuild the
    // player instead of leaving a blank container.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, lottiePath, speed]);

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
 * An explorer who walks out along a route, turns around drawn-style, and
 * walks back — all inside the `explorer-turn` Lottie timeline. The parent
 * .panda-glide still drives translation (with a dwell at each end); speed
 * keeps the gait matched when the glide duration differs from 3.2s.
 */
export function ExplorerTurn({
  className = '',
  turnCycle,
}: {
  /** Sizing classes for the explorer image (height + w-auto). */
  className?: string;
  /** Full out-and-back cycle duration, e.g. '4.8s'; default timeline is 6.4s. */
  turnCycle?: string;
}) {
  const seconds = turnCycle ? Number.parseFloat(turnCycle) : 6.4;
  const speed = Number.isFinite(seconds) && seconds > 0 ? 6.4 / seconds : 1;
  return <RedPanda pose="explorer" motion="turn" speed={speed} className={className} />;
}

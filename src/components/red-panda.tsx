import { useEffect, useState, type CSSProperties } from 'react';

/**
 * Pippin the red panda — the Memorisle mascot from the character sheet
 * (public/pippin/*.webp, cut out of the approved illustration at
 * #E85A2D / #FFF6E6 / #2C1B18 / #F6B325 / #1E5C46).
 *
 * One artwork per job, so the pose always matches the moment:
 * `welcome` waves hello, `explorer` treks the trail in his pith hat,
 * `study` reads with his glasses on, `streak` runs with a flame in paw,
 * `celebration` leaps with a gem, `lightbulb` has just had an idea,
 * `encourage` holds the "KEEP GOING!" banner and `tired` naps on a
 * stack of books. The legacy pose names (`rest`, `walk`, `dance`,
 * `cheer`, `lost`) are kept as aliases so older call sites keep working.
 *
 * Motion lives in index.css: each pose gets its own small loop (trot,
 * breathing, celebration hop, sway, droop…) echoing the reference GIF,
 * and everything stops under `prefers-reduced-motion`.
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

export function RedPanda({
  pose = 'welcome',
  className = '',
  label,
}: {
  pose?: RedPandaPose;
  className?: string;
  label?: string;
}) {
  const art = POSE_ART[pose];
  const text = label ?? POSE_ALT[art];
  // The explorer walk cycle is an animated WebP; honour reduced motion by
  // swapping in the still first pose (CSS cannot pause an animated image).
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  );
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return undefined;
    const onChange = () => setReducedMotion(query.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);
  const src = art === 'explorer' && reducedMotion ? '/pippin/explorer-static.webp' : `/pippin/${art}.webp`;

  return (
    <img
      src={src}
      alt={label ? text : ''}
      role={label ? 'img' : undefined}
      aria-hidden={label ? undefined : true}
      draggable={false}
      decoding="async"
      className={`panda panda--${art} select-none object-contain ${className}`}
    />
  );
}

/**
 * An explorer who walks out along a route and turns around at the end.
 * Two stacked copies of the walk cycle (right-facing and mirrored) trade
 * places through a crouch-hop-squash turn (see .panda-turn in index.css),
 * so he reverses direction the way a drawn character would. The parent
 * .panda-glide drives translation; sync --turn-cycle to 2× its duration.
 */
export function ExplorerTurn({
  className = '',
  turnCycle,
}: {
  /** Sizing classes for the explorer image (height + w-auto). */
  className?: string;
  /** CSS duration for one full out-and-back cycle, e.g. '6.4s'. */
  turnCycle?: string;
}) {
  return (
    <span
      className="panda-turn"
      style={turnCycle ? ({ '--turn-cycle': turnCycle } as CSSProperties) : undefined}
    >
      <span className="panda-turn-right block">
        <RedPanda pose="explorer" className={className} />
      </span>
      <span className="panda-turn-left" aria-hidden>
        <RedPanda pose="explorer" className={`${className} -scale-x-100`} />
      </span>
    </span>
  );
}

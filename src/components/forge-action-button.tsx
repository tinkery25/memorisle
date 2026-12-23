import { Check, Flag, Loader2, Lock, LockOpen, Pencil } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export type ForgePhase = 'idle' | 'working' | 'unlocking' | 'done';
export type ForgeTone = 'sidebar' | 'primary' | 'outline' | 'sidebar-outline' | 'danger' | 'pop-primary' | 'pop-light';

type Props = {
  phase: ForgePhase;
  /** Omit when the button is a form submit. */
  onClick?: () => void;
  idle: ReactNode;
  disabled?: boolean;
  testId?: string;
  workingLabel?: string;
  unlockLabel?: string;
  doneLabel?: string;
  className?: string;
  type?: 'button' | 'submit';
  size?: 'md' | 'sm';
  tone?: ForgeTone;
  fullWidth?: boolean;
  /** `entry` uses the map lock (sign-in); `route` uses a destination flag. */
  marker?: 'entry' | 'route';
  /** Focus the button when it mounts (used by the quiz feedback sheet). */
  autoFocus?: boolean;
};

const RAYS = Array.from({ length: 8 }, (_, index) => index);

const TONE_IDLE: Record<ForgeTone, string> = {
  sidebar: 'bg-sidebar-primary text-sidebar-primary-foreground',
  primary: 'bg-primary text-primary-foreground',
  outline: 'border border-border bg-card text-primary',
  'sidebar-outline': 'border border-sidebar-border bg-transparent text-sidebar-foreground',
  danger: 'bg-destructive text-white',
  'pop-primary': 'bg-primary text-primary-foreground',
  'pop-light': 'bg-card text-foreground',
};

const TONE_STAMP: Record<ForgeTone, string> = {
  sidebar: 'bg-foreground text-sidebar-primary',
  primary: 'bg-primary-foreground text-primary',
  outline: 'bg-primary text-primary-foreground',
  'sidebar-outline': 'bg-sidebar-primary text-sidebar-foreground',
  danger: 'bg-white text-destructive',
  'pop-primary': 'bg-primary-foreground text-primary',
  'pop-light': 'bg-primary text-primary-foreground',
};

/** The chunky 3D idle pill used on the public/login pages. */
const TONE_POP: Partial<Record<ForgeTone, string>> = {
  'pop-primary': 'forge-pop',
  'pop-light': 'forge-pop forge-pop-light',
};

/**
 * The button from the reference recording, translated to study:
 * the pill becomes an ink track, a pencil draws the route, the map lock opens
 * (entry actions only), then a check stamps the page.
 *
 * Used for every action that waits on the network so the app has one
 * processing language instead of a mix of spinners and quiet text swaps.
 */
export function ForgeActionButton({
  phase,
  onClick,
  idle,
  disabled = false,
  testId,
  workingLabel = 'Tracing your route',
  unlockLabel = 'Map unlocked',
  doneLabel = 'Done',
  className = '',
  type = 'button',
  size = 'md',
  tone = 'sidebar',
  fullWidth = true,
  marker = 'route',
  autoFocus = false,
}: Props) {
  const [fill, setFill] = useState(0);

  useEffect(() => {
    if (phase === 'idle') {
      setFill(0);
      return;
    }
    if (phase === 'working') {
      setFill(0);
      const frame = window.requestAnimationFrame(() => setFill(82));
      return () => window.cancelAnimationFrame(frame);
    }
    setFill(100);
    return undefined;
  }, [phase]);

  const busy = phase !== 'idle';
  const onTrack = phase === 'working' || phase === 'unlocking';
  const label = phase === 'unlocking' ? unlockLabel : workingLabel;
  const compact = size === 'sm';
  const trackHeight = compact ? 'h-5' : 'h-7';
  const markerSize = compact ? 'size-5' : 'size-6';
  const pencilSize = compact ? 'size-3' : 'size-3.5';

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      autoFocus={autoFocus}
      data-testid={testId}
      data-phase={phase}
      aria-busy={busy}
      aria-live="polite"
      className={`relative flex items-center justify-center overflow-hidden rounded-full font-semibold disabled:cursor-not-allowed ${
        fullWidth ? 'w-full' : ''
      } ${!fullWidth && onTrack && !compact ? 'min-w-[220px]' : ''} ${
        compact ? 'min-h-[38px] px-4 text-xs' : 'min-h-[52px] px-5 text-sm'
      } ${
        onTrack ? 'bg-foreground text-background ring-1 ring-sidebar-border' : TONE_IDLE[tone]
      } ${TONE_POP[tone] ?? ''} ${disabled && !busy ? 'opacity-60' : ''} ${className}`}
    >
      {phase === 'idle' && <span className="flex items-center justify-center gap-2">{idle}</span>}

      {onTrack && compact && (
        <span className="flex items-center justify-center gap-2">
          <Loader2 className={`${pencilSize} animate-spin`} />
          <span>{label.replace(/…$/, '')}…</span>
        </span>
      )}

      {onTrack && !compact && (
        <span className="flex w-full items-center gap-3">
          <span
            className={`shrink-0 font-mono uppercase tracking-[0.14em] opacity-75 ${
              compact ? 'text-[8px]' : 'text-[9px]'
            }`}
          >
            {label}
          </span>
          <span className={`relative flex-1 ${trackHeight}`} aria-hidden>
            <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-sidebar-primary opacity-25" />
            <span
              className={`absolute left-0 top-1/2 h-px -translate-y-1/2 bg-sidebar-primary transition-[width] ease-out ${
                phase === 'unlocking' ? 'duration-300' : 'duration-[1100ms]'
              }`}
              style={{ width: `${fill}%` }}
            />
            <span
              className={`absolute top-1/2 -translate-y-1/2 text-sidebar-primary transition-[left,opacity] ease-out ${
                phase === 'unlocking' ? 'opacity-0 duration-300' : 'forge-pencil duration-[1100ms]'
              }`}
              style={{ left: `calc(${fill}% - 18px)` }}
            >
              <Pencil className={`${pencilSize} -rotate-[135deg]`} strokeWidth={2} />
            </span>
            <span
              className={`absolute right-0 top-1/2 grid -translate-y-1/2 place-items-center rounded-full border text-sidebar-primary ${markerSize} ${
                phase === 'unlocking'
                  ? 'forge-lock-open border-sidebar-primary/80'
                  : 'border-sidebar-primary/35'
              }`}
            >
              {marker === 'entry' ? (
                phase === 'unlocking' ? (
                  <LockOpen className={pencilSize} />
                ) : (
                  <Lock className={pencilSize} />
                )
              ) : (
                <Flag className={pencilSize} />
              )}
            </span>
          </span>
        </span>
      )}

      {phase === 'done' && (
        <span className="flex items-center justify-center gap-2.5">
          <span
            className={`forge-stamp relative grid place-items-center rounded-full ${markerSize} ${TONE_STAMP[tone]}`}
          >
            <Check className={`forge-check ${compact ? 'size-3' : 'size-4'}`} strokeWidth={3} />
            <span className="forge-rays" aria-hidden>
              {RAYS.map((ray) => (
                <i key={ray} style={{ '--a': `${ray * 45}deg` } as CSSProperties} />
              ))}
            </span>
          </span>
          <span>{doneLabel}</span>
        </span>
      )}
    </button>
  );
}

/**
 * Phase state for actions driven by mutations or async handlers.
 * `succeed` shows the stamp briefly, then returns to idle so the button can be
 * used again; `fail` drops straight back to idle.
 */
export function useForgePhase(holdMs = 700) {
  const [phase, setPhase] = useState<ForgePhase>('idle');
  const timer = useRef<number | null>(null);

  const clear = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => clear, [clear]);

  const begin = useCallback(() => {
    clear();
    setPhase('working');
  }, [clear]);

  const succeed = useCallback(() => {
    clear();
    setPhase('done');
    timer.current = window.setTimeout(() => {
      setPhase('idle');
      timer.current = null;
    }, holdMs);
  }, [clear, holdMs]);

  const fail = useCallback(() => {
    clear();
    setPhase('idle');
  }, [clear]);

  return { phase, begin, succeed, fail };
}

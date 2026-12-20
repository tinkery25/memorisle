import { useEffect, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Check, Flag } from 'lucide-react';
import { Confetti } from '@/components/celebration';
import { RedPanda } from '@/components/red-panda';

const pad = (value: number) => String(value).padStart(2, '0');

/**
 * The moment a zone is crossed. The panda walks the short trail to the stop
 * that just opened; when every stop is mastered it stops walking and dances.
 */
export function ZoneCrossing({
  completedNumber,
  totalZones,
  destinationTitle,
  allMastered,
}: {
  /** 1-based number of the zone that was just completed. */
  completedNumber: number;
  totalZones: number;
  destinationTitle?: string;
  allMastered: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<'ready' | 'walking' | 'landed'>(
    allMastered || reducedMotion ? 'landed' : 'ready',
  );

  useEffect(() => {
    if (allMastered || reducedMotion) {
      setPhase('landed');
      return undefined;
    }
    setPhase('ready');
    const start = window.setTimeout(() => setPhase('walking'), 180);
    const land = window.setTimeout(() => setPhase('landed'), 3450);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(land);
    };
  }, [allMastered, reducedMotion, completedNumber]);

  if (allMastered) {
    return (
      <section
        data-testid="red-panda-trail-complete"
        aria-live="polite"
        className="relative mt-6 overflow-hidden rounded-[14px] border border-border/80 bg-card p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="field-label text-accent">Map complete</p>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            {pad(totalZones)} / {pad(totalZones)} zones
          </span>
        </div>
        <div className="relative mt-3 flex flex-col items-center overflow-hidden rounded-[12px] bg-secondary/20 px-4 py-5 text-center">
          <Confetti pieces={22} />
          <RedPanda pose="celebration" className="size-24" label="Pippin celebrating" />
          <p className="mt-3 font-display text-2xl leading-tight">Every zone crossed.</p>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
            Pippin is celebrating on the last stop. The whole island is yours.
          </p>
        </div>
      </section>
    );
  }

  const destinationNumber = completedNumber + 1;
  const landed = phase === 'landed';

  return (
    <section
      data-testid="red-panda-crossing"
      aria-live="polite"
      className="relative mt-6 overflow-hidden rounded-[14px] border border-border/80 bg-card p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="field-label text-accent">Trail crossing</p>
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          Zone {pad(completedNumber)} → {pad(destinationNumber)}
        </span>
      </div>

      <div className="relative mt-4 h-[88px]" aria-hidden>
        <div className="absolute inset-x-7 bottom-3 border-t-2 border-dashed border-border" />
        <span className="absolute bottom-3 left-7 grid size-7 -translate-x-1/2 translate-y-1/2 place-items-center rounded-full border-2 border-primary bg-card text-primary">
          <Check className="size-3.5" strokeWidth={3} />
        </span>
        <span
          data-testid="crossing-destination-marker"
          className="absolute bottom-3 right-7 grid size-7 translate-x-1/2 translate-y-1/2 place-items-center rounded-full border-2 border-border bg-card text-muted-foreground"
        >
          <Flag className="size-3.5" />
        </span>
        <div
          data-testid="red-panda-walker"
          className={`absolute bottom-1.5 z-10 transition-[left] ease-in-out ${
            phase === 'ready' ? 'duration-0' : 'duration-[3200ms]'
          }`}
          style={{ left: phase === 'ready' ? 'calc(1.75rem - 1.5rem)' : 'calc(100% - 5.5rem)' }}
        >
          <RedPanda
            pose={landed ? 'celebration' : 'explorer'}
            className="h-14 w-auto"
            label={landed ? 'Pippin at the next zone' : 'Pippin walking to the next zone'}
          />
        </div>
      </div>

      <div className="mt-2 flex items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            Zone {pad(completedNumber)}
          </p>
          <p className="text-xs text-muted-foreground">Complete</p>
        </div>
        <div className="text-right">
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            Zone {pad(destinationNumber)}
          </p>
          <p className={`text-xs font-semibold ${landed ? 'text-primary' : 'text-muted-foreground'}`}>
            {landed ? 'Open' : 'Opening…'}
          </p>
        </div>
      </div>

      <p className="mt-3 text-sm leading-relaxed" data-testid="text-crossing-destination">
        {landed ? (
          <>
            Crossed into Zone {pad(destinationNumber)}
            {destinationTitle ? <span className="text-muted-foreground"> · {destinationTitle}</span> : null}.
          </>
        ) : (
          <span className="text-muted-foreground">Pippin is carrying you to the next stop.</span>
        )}
      </p>
    </section>
  );
}

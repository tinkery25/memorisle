import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check, Flag } from 'lucide-react';
import { Confetti } from '@/components/celebration';
import { RedPanda } from '@/components/red-panda';
import { ExplorerJourney } from '@/components/explorer';
import { EXPLORER_ASPECT } from '@/lib/explorer-engine';
import { SPRINGS } from '@/lib/motion';

const pad = (value: number) => String(value).padStart(2, '0');

/** Explorer canvas size while crossing the trail (h-14 = 56px tall). */
const SPRITE_PX = 56;
const START_X = 72; // root anchor (canvas centre) at the start of the crossing
const END_INSET = 28; // root anchor lands on the destination marker (right-7)
const CANVAS_LEFT = START_X - (SPRITE_PX * EXPLORER_ASPECT) / 2;
const CANVAS_TOP = 31; // puts the galloping feet on the dashed trail (y ≈ 82)
const CELEBRATION_SRC = '/pippin/celebration.webp';

type CrossingPhase = 'ready' | 'walking' | 'landed';

/**
 * The moment a zone is crossed. The panda gallops the trail at the atlas's
 * fixed cruise cadence (10 fps) — travel time follows distance, never a
 * clamped duration — then springs into the celebration still inside the same
 * track. No CSS cross-fade pair and no mounted celebration Lottie: the arrival
 * is one Framer spring settle, and the journey canvas unmounts when it lands.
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
  const trackRef = useRef<HTMLDivElement>(null);
  const [trackW, setTrackW] = useState(0);
  const [runKey, setRunKey] = useState(0);
  const [phase, setPhase] = useState<CrossingPhase>(allMastered || reducedMotion ? 'landed' : 'ready');
  const [settled, setSettled] = useState(allMastered || reducedMotion);

  // Reset whenever a new crossing starts (or mastery/reduced motion changes).
  useEffect(() => {
    setRunKey((key) => key + 1);
    setPhase(allMastered || reducedMotion ? 'landed' : 'ready');
    setSettled(allMastered || reducedMotion);
  }, [allMastered, reducedMotion, completedNumber]);

  // Measure the trail width so travel distance (and therefore duration) follows the rendered card.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return undefined;
    const measure = () => setTrackW(Math.round(track.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [allMastered]);

  const travelDistance = Math.max(80, trackW - START_X - END_INSET);

  // Let the result card register, then set off.
  useEffect(() => {
    if (allMastered || reducedMotion) return undefined;
    if (phase !== 'ready' || trackW <= 0) return undefined;
    const start = window.setTimeout(() => setPhase('walking'), 180);
    return () => window.clearTimeout(start);
  }, [allMastered, reducedMotion, phase, trackW, runKey]);

  const handleArrived = useCallback(() => {
    setPhase((current) => (current === 'walking' ? 'landed' : current));
  }, []);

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
  const arrived = phase === 'landed';
  const showJourney = !reducedMotion && (phase === 'walking' || (arrived && !settled)) && trackW > 0;
  const showCelebration = reducedMotion || phase !== 'ready';
  const destCenter = START_X + travelDistance;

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

      <div ref={trackRef} className="relative mt-4 h-[88px]" aria-hidden>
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

        {showJourney && (
          <motion.div
            data-testid="red-panda-walker"
            data-phase={phase}
            className="absolute z-10"
            style={{ left: CANVAS_LEFT, top: CANVAS_TOP }}
            animate={{ opacity: arrived ? 0 : 1, y: arrived ? 8 : 0, scale: arrived ? 0.92 : 1 }}
            transition={SPRINGS.gentle}
          >
            <ExplorerJourney
              key={runKey}
              dxCss={travelDistance}
              ease="gait"
              onDone={handleArrived}
              label="Pippin walking to the next zone"
              className="h-14 w-auto"
            />
          </motion.div>
        )}

        {showCelebration && (
          <div
            data-testid={showJourney ? undefined : 'red-panda-walker'}
            data-phase={phase}
            className="absolute bottom-[6px] z-10"
            style={{ left: destCenter, transform: 'translateX(-50%)' }}
          >
            {reducedMotion ? (
              <img
                src={CELEBRATION_SRC}
                alt=""
                aria-hidden
                draggable={false}
                decoding="async"
                className="h-14 w-auto"
              />
            ) : (
              <motion.img
                key={runKey}
                src={CELEBRATION_SRC}
                alt=""
                aria-hidden
                draggable={false}
                decoding="async"
                className="h-14 w-auto drop-shadow-[0_4px_6px_rgba(34,47,42,.12)]"
                initial={{ opacity: 0, scale: 0.72, y: 8 }}
                animate={arrived ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: 0.72, y: 8 }}
                transition={SPRINGS.bouncy}
                onAnimationComplete={() => {
                  if (arrived) setSettled(true);
                }}
              />
            )}
          </div>
        )}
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
          <p className={`text-xs font-semibold ${arrived ? 'text-primary' : 'text-muted-foreground'}`}>
            {arrived ? 'Open' : 'Opening…'}
          </p>
        </div>
      </div>

      <p className="mt-3 text-sm leading-relaxed" data-testid="text-crossing-destination">
        {arrived ? (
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

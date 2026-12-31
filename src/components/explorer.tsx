import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import {
  EXPLORER_ASPECT,
  EXPLORER_CANVAS,
  EXPLORER_POSTER,
  explorerJourneyDistanceCss,
  ExplorerIdleEngine,
  ExplorerJourneyEngine,
  ExplorerLoopEngine,
  ExplorerPainter,
  hasExplorerTravel,
  type ExplorerSegment,
  type GallopSegment,
  type JourneyOptions,
} from '@/lib/explorer-engine';

const POSTER_STYLE = {
  backgroundImage: `url(${EXPLORER_POSTER})`,
  backgroundSize: '100% 100%',
  backgroundRepeat: 'no-repeat',
} as const;

function clearPoster(canvas: HTMLCanvasElement | null): void {
  if (canvas) canvas.style.backgroundImage = 'none';
}

function ariaProps(label?: string) {
  return label
    ? ({ role: 'img', 'aria-label': label } as const)
    : ({ 'aria-hidden': true } as const);
}

export type ExplorerCanvasHandle = {
  /** Draw the gallop frame for a logical ground distance (CSS px * 206 / height). */
  paintDistance: (segment: GallopSegment, distanceLogical: number) => void;
  paintTurn: (index: number) => void;
  paint: (segment: ExplorerSegment, frame: number) => void;
  clear: () => void;
};

/**
 * Bare rAF-driven sprite canvas for callers that own the clock themselves
 * (the island walker). The poster is a CSS background until the first real
 * frame lands, so nothing flashes and the element keeps its exact box.
 */
export const ExplorerCanvas = forwardRef<
  ExplorerCanvasHandle,
  { className?: string; label?: string; segments?: ExplorerSegment[] }
>(function ExplorerCanvas({ className = '', label, segments = ['right', 'left'] }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const painterRef = useRef<ExplorerPainter | null>(null);
  const segKey = segments.join(',');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const painter = new ExplorerPainter(canvas);
    painterRef.current = painter;
    let alive = true;
    void painter.load(segKey.split(',') as ExplorerSegment[]).then((ok) => {
      if (alive && ok && painterRef.current === painter) {
        // paint the neutral first frame until the owning loop asks for more
        if (painter.paintDistance('right', 0)) clearPoster(canvas);
      }
    });
    return () => {
      alive = false;
      painterRef.current = null;
    };
  }, [segKey]);

  useImperativeHandle(
    ref,
    () => ({
      paintDistance(segment, distanceLogical) {
        if (painterRef.current?.paintDistance(segment, distanceLogical)) clearPoster(canvasRef.current);
      },
      paintTurn(index) {
        if (painterRef.current?.paint('turn', index)) clearPoster(canvasRef.current);
      },
      paint(segment, frame) {
        if (painterRef.current?.paint(segment, frame)) clearPoster(canvasRef.current);
      },
      clear() {
        painterRef.current?.clear();
      },
    }),
    [],
  );

  return (
    <canvas
      ref={canvasRef}
      width={EXPLORER_CANVAS.w}
      height={EXPLORER_CANVAS.h}
      data-explorer="canvas"
      className={`explorer-canvas select-none ${className}`}
      style={{ aspectRatio: String(EXPLORER_ASPECT), ...POSTER_STYLE }}
      {...ariaProps(label)}
    />
  );
});

/**
 * Out-and-back explorer: gallops right, brakes (ease-out), turns once in
 * place using the drawn turn clip, accelerates left, and back again. One rAF
 * clock moves the sprite and picks frames from distance travelled.
 */
export function ExplorerLoop({
  className = '',
  label,
  travelCss,
  turnCycle,
  liftLogical,
  speedScale,
}: {
  className?: string;
  label?: string;
  /** One-way path length in CSS px; defaults to 360 logical px scaled to the element. */
  travelCss?: number;
  /** Legacy: full out-and-back cycle duration in seconds. */
  turnCycle?: number;
  /** Gentle upward arc in logical px (peaks mid-path). */
  liftLogical?: number;
  speedScale?: number;
}) {
  const reducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const idle = !hasExplorerTravel(travelCss);

  useEffect(() => {
    if (reducedMotion || idle) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const engine = new ExplorerLoopEngine(canvas, {
      travelCss,
      turnCycle,
      liftLogical,
      speedScale,
      onState: () => clearPoster(canvas),
    });
    void engine.start();
    return () => engine.destroy();
  }, [reducedMotion, idle, travelCss, turnCycle, liftLogical, speedScale]);

  if (idle) {
    return <ExplorerIdle className={className} label={label} speedScale={speedScale} />;
  }

  if (reducedMotion) {
    return (
      <img
        src={EXPLORER_POSTER}
        alt={label ?? ''}
        {...ariaProps(label)}
        draggable={false}
        decoding="async"
        className={`panda panda--explorer select-none object-contain ${className}`}
        style={{ aspectRatio: String(EXPLORER_ASPECT) }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      width={EXPLORER_CANVAS.w}
      height={EXPLORER_CANVAS.h}
      data-explorer="loop"
      data-testid="explorer-loop"
      className={`explorer-canvas select-none ${className}`}
      style={{ aspectRatio: String(EXPLORER_ASPECT), ...POSTER_STYLE }}
      {...ariaProps(label)}
    />
  );
}

/** In-place gallop for mascot contexts that do not travel. */
export function ExplorerIdle({
  className = '',
  label,
  speedScale,
}: {
  className?: string;
  label?: string;
  speedScale?: number;
}) {
  const reducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (reducedMotion) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const engine = new ExplorerIdleEngine(canvas, {
      speedScale,
      onPaint: () => clearPoster(canvas),
    });
    void engine.start();
    return () => engine.destroy();
  }, [reducedMotion, speedScale]);

  if (reducedMotion) {
    return (
      <img
        src={EXPLORER_POSTER}
        alt={label ?? ''}
        {...ariaProps(label)}
        draggable={false}
        decoding="async"
        className={`panda panda--explorer select-none object-contain ${className}`}
        style={{ aspectRatio: String(EXPLORER_ASPECT) }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      width={EXPLORER_CANVAS.w}
      height={EXPLORER_CANVAS.h}
      data-explorer="idle"
      className={`explorer-canvas select-none ${className}`}
      style={{ aspectRatio: String(EXPLORER_ASPECT), ...POSTER_STYLE }}
      {...ariaProps(label)}
    />
  );
}

/** One-way journey (splash intro): travel and frames share the same clock. */
export function ExplorerJourney({
  className = '',
  label,
  dxCss,
  dyCss = 0,
  duration,
  speedScale,
  ease,
  onDone,
}: {
  className?: string;
  label?: string;
  dxCss: number;
  dyCss?: number;
  duration?: number;
  speedScale?: number;
  ease?: JourneyOptions['ease'];
  onDone?: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const idle = !hasExplorerTravel(explorerJourneyDistanceCss(dxCss, dyCss));

  useEffect(() => {
    if (idle) {
      onDoneRef.current?.();
      return undefined;
    }
    if (reducedMotion) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const engine = new ExplorerJourneyEngine(canvas, {
      dxCss,
      dyCss,
      duration,
      speedScale,
      ease,
      onProgress: () => clearPoster(canvas),
      onDone: () => onDoneRef.current?.(),
    });
    void engine.start();
    return () => engine.destroy();
  }, [reducedMotion, idle, dxCss, dyCss, duration, speedScale, ease]);

  if (idle) {
    return <ExplorerIdle className={className} label={label} speedScale={speedScale} />;
  }

  if (reducedMotion) {
    return (
      <img
        src={EXPLORER_POSTER}
        alt={label ?? ''}
        {...ariaProps(label)}
        draggable={false}
        decoding="async"
        className={`panda panda--explorer select-none object-contain ${className}`}
        style={{ aspectRatio: String(EXPLORER_ASPECT) }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      width={EXPLORER_CANVAS.w}
      height={EXPLORER_CANVAS.h}
      data-explorer="journey"
      className={`explorer-canvas select-none ${className}`}
      style={{ aspectRatio: String(EXPLORER_ASPECT), ...POSTER_STYLE }}
      {...ariaProps(label)}
    />
  );
}

/**
 * Pippin explorer engine.
 *
 * One requestAnimationFrame clock owns both the sprite's travel and its frame
 * choice. Frames come from the packed WebP atlases in `explorer-atlas.ts`
 * (cut from reference/gallop.gif at 10 fps) and advance purely from distance
 * travelled:
 *
 *   frame = floor(distance / strideLength * framesPerCycle) % framesPerCycle
 *
 * so planted feet move at exactly ground speed (no skating) while the panda
 * accelerates, brakes, and turns. The turn clip (drawn right -> left) plays
 * once in place, forwards for a right-to-left turn and backwards for the
 * return, so the asymmetric satchel is never mirrored.
 */
import { EXPLORER_ATLASES, EXPLORER_CANVAS } from './explorer-atlas.ts';

export { EXPLORER_CANVAS };

export type ExplorerSegment = 'right' | 'turn' | 'left';
export type GallopSegment = 'right' | 'left';

export const EXPLORER_FPS = 10;
export const FRAMES_PER_CYCLE: Record<GallopSegment, number> = { right: 8, left: 12 };
export const TURN_FRAMES = 6;

/** Gait constants in logical canvas pixels (logical canvas is 482x206). */
export const EXPLORER_GAIT = {
  /** Logical px per 0.1 s frame at the reference 10 fps gallop. */
  perFrame: 26.875,
  /** Logical px/s at full gallop. */
  speed: 268.75,
  /** Logical px per full leg cycle: 8 frames right, 12 frames left. */
  stride: { right: 215, left: 322.5 } as Record<GallopSegment, number>,
  /** Turn clip duration (6 drawn frames at 10 fps). */
  turnSeconds: 0.6,
  /** Launch / braking ramp (velocity ramps linearly to zero). */
  brakeSeconds: 0.24,
} as const;

export const EXPLORER_ANCHOR = { x: EXPLORER_CANVAS.w / 2, y: EXPLORER_CANVAS.h / 2 } as const;
export const EXPLORER_POSTER = '/pippin/explorer/poster.webp';
/** Frame drawn in poster.webp (right clip frame 6, f11); every actor starts on it so the canvas swap is seamless. */
export const EXPLORER_POSTER_FRAME = 6;
export const EXPLORER_ASPECT = EXPLORER_CANVAS.w / EXPLORER_CANVAS.h;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Truncate (never round up) a frame coordinate for the DOM telemetry attributes. */
const trunc5 = (n: number) => (Math.floor(n * 1e5) / 1e5).toFixed(5);

/** frame = floor(distance / strideLength * framesPerCycle) % framesPerCycle */
export function explorerDistanceToFrame(segment: GallopSegment, distanceLogical: number): number {
  const frames = FRAMES_PER_CYCLE[segment];
  const laps = (distanceLogical / EXPLORER_GAIT.stride[segment]) * frames;
  return ((Math.floor(laps) % frames) + frames) % frames;
}

/**
 * Zero-distance guard: a travel rig with no path length renders ExplorerIdle
 * instead of running its gallop/turn cycle in place. `undefined` means the
 * loop rig's default 360-logical-px path.
 */
export function hasExplorerTravel(travelCss: number | undefined): boolean {
  return travelCss === undefined || (Number.isFinite(travelCss) && travelCss > 0);
}

/** Safe CSS travel distance for a one-way journey; non-finite input means zero travel. */
export function explorerJourneyDistanceCss(dxCss: number, dyCss = 0): number {
  return Number.isFinite(dxCss) && Number.isFinite(dyCss) ? Math.hypot(dxCss, dyCss) : 0;
}

/* -------------------------------------------------------------------------- */
/*  Atlas loading                                                              */
/* -------------------------------------------------------------------------- */

const atlasCache = new Map<ExplorerSegment, Promise<HTMLImageElement>>();

export function loadExplorerAtlas(segment: ExplorerSegment): Promise<HTMLImageElement> {
  let pending = atlasCache.get(segment);
  if (!pending) {
    pending = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        const settle = () => resolve(img);
        // decode() warms the bitmap so the first draw never paints blank.
        if (typeof img.decode === 'function') img.decode().then(settle, settle);
        else settle();
      };
      img.onerror = () => {
        atlasCache.delete(segment);
        reject(new Error(`explorer atlas failed: ${segment}`));
      };
      img.src = EXPLORER_ATLASES[segment].file;
    });
    atlasCache.set(segment, pending);
  }
  return pending;
}

export async function preloadExplorer(segments: ExplorerSegment[] = ['right', 'turn', 'left']): Promise<boolean> {
  try {
    await Promise.all(segments.map((segment) => loadExplorerAtlas(segment)));
    return true;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/*  Canvas painter                                                             */
/* -------------------------------------------------------------------------- */

export class ExplorerPainter {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private images: Partial<Record<ExplorerSegment, HTMLImageElement>> = {};
  private loaded = false;
  private lastSegment: ExplorerSegment | null = null;
  private lastFrame = -1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    if (canvas.width !== EXPLORER_CANVAS.w) canvas.width = EXPLORER_CANVAS.w;
    if (canvas.height !== EXPLORER_CANVAS.h) canvas.height = EXPLORER_CANVAS.h;
    this.ctx = canvas.getContext('2d');
    if (this.ctx) {
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = 'high';
    }
  }

  get ready(): boolean {
    return this.loaded;
  }

  async load(segments: ExplorerSegment[] = ['right', 'turn', 'left']): Promise<boolean> {
    if (this.loaded) return true;
    try {
      const images = await Promise.all(segments.map((segment) => loadExplorerAtlas(segment)));
      segments.forEach((segment, index) => {
        this.images[segment] = images[index];
      });
      this.loaded = true;
      return true;
    } catch {
      return false;
    }
  }

  paint(segment: ExplorerSegment, frameIndex: number): boolean {
    const ctx = this.ctx;
    const image = this.images[segment];
    if (!ctx || !image) return false;
    const frames = EXPLORER_ATLASES[segment].frames;
    const index = clamp(Math.round(frameIndex), 0, frames.length - 1);
    const frame = frames[index];
    ctx.clearRect(0, 0, EXPLORER_CANVAS.w, EXPLORER_CANVAS.h);
    ctx.drawImage(
      image,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      EXPLORER_ANCHOR.x + frame.ox,
      EXPLORER_ANCHOR.y + frame.oy,
      frame.w,
      frame.h,
    );
    if (this.lastSegment !== segment || this.lastFrame !== index) {
      this.lastSegment = segment;
      this.lastFrame = index;
      this.canvas.dataset.explorerSegment = segment;
      this.canvas.dataset.explorerFrame = String(index);
    }
    return true;
  }

  paintDistance(segment: GallopSegment, distanceLogical: number): boolean {
    return this.paint(segment, explorerDistanceToFrame(segment, distanceLogical));
  }

  clear(): void {
    this.ctx?.clearRect(0, 0, EXPLORER_CANVAS.w, EXPLORER_CANVAS.h);
  }
}

/* -------------------------------------------------------------------------- */
/*  Pure loop schedule: run right -> brake -> turn -> run left -> brake -> turn */
/* -------------------------------------------------------------------------- */

export type LoopPhase =
  | 'accelRight'
  | 'runRight'
  | 'decelRight'
  | 'turnToLeft'
  | 'accelLeft'
  | 'runLeft'
  | 'decelLeft'
  | 'turnToRight';

export type LoopTiming = {
  /** one-way path length in logical px */
  L: number;
  /** cruise speed in logical px/s */
  v0: number;
  /** distance covered while braking (also while launching) */
  dBrake: number;
  tBrake: number;
  tTurn: number;
  /** cumulative loop-clock phase boundaries (seconds) */
  tAccelEnd: number;
  tRunEnd: number;
  tDecelEnd: number;
  tTurnLeftEnd: number;
  tAccelLeftEnd: number;
  tRunLeftEnd: number;
  tDecelLeftEnd: number;
  /** full out-and-back period (seconds) */
  loopSeconds: number;
};

export type LoopSnapshot = {
  phase: LoopPhase;
  segment: ExplorerSegment;
  frame: number;
  /** logical px offset from the centre of the path */
  x: number;
  /** logical px along the one-way path (0..L) */
  s: number;
  /** logical px/s */
  velocity: number;
};

/**
 * Build the out-and-back schedule. Launch and braking ramp velocity
 * linearly from/to zero (position eases in/out quadratically), handing over
 * to the turn clip at exactly zero speed so no running pose sits frozen.
 *
 * Loop period = 2L/v0 + 2 tBrake + 2 tTurn. When `turnCycle` (seconds) is
 * supplied the cruise speed is solved so the whole loop lasts that long.
 */
export function createLoopTiming(
  L: number,
  options: { turnCycle?: number; speedScale?: number; brakeSeconds?: number; turnSeconds?: number } = {},
): LoopTiming {
  const length = Math.max(1, L);
  const tBrake = options.brakeSeconds ?? EXPLORER_GAIT.brakeSeconds;
  const tTurn = options.turnSeconds ?? EXPLORER_GAIT.turnSeconds;
  const fixed = 2 * tBrake + 2 * tTurn;
  let v0: number = EXPLORER_GAIT.speed;
  if (options.turnCycle && options.turnCycle > fixed + 0.3) {
    v0 = (2 * length) / (options.turnCycle - fixed);
  }
  v0 = clamp(v0, EXPLORER_GAIT.speed * 0.4, EXPLORER_GAIT.speed * 2.2) * (options.speedScale ?? 1);
  // Keep braking/launching inside the path even on tiny routes.
  v0 = Math.min(v0, (length * 0.44 * 2) / tBrake);
  const dBrake = (v0 * tBrake) / 2;
  const tRun = Math.max(0, (length - 2 * dBrake) / v0);
  let t = 0;
  const tAccelEnd = (t += tBrake);
  const tRunEnd = (t += tRun);
  const tDecelEnd = (t += tBrake);
  const tTurnLeftEnd = (t += tTurn);
  const tAccelLeftEnd = (t += tBrake);
  const tRunLeftEnd = (t += tRun);
  const tDecelLeftEnd = (t += tBrake);
  const loopSeconds = t + tTurn;
  return {
    L: length,
    v0,
    dBrake,
    tBrake,
    tTurn,
    tAccelEnd,
    tRunEnd,
    tDecelEnd,
    tTurnLeftEnd,
    tAccelLeftEnd,
    tRunLeftEnd,
    tDecelLeftEnd,
    loopSeconds,
  };
}

/** Loop-clock time at which path coordinate `s` is reached while running right. */
export function loopClockForS(timing: LoopTiming, s: number): number {
  const { L, v0, dBrake: db, tBrake } = timing;
  const target = clamp(s, 0, L);
  if (target <= db) {
    // rightward launch: s = db * u^2
    return tBrake * Math.sqrt(target / Math.max(1e-9, db));
  }
  if (target <= L - db) {
    return tBrake + (target - db) / v0;
  }
  // rightward braking: s = L - db * (1 - u)^2
  const u = 1 - Math.sqrt(clamp((L - target) / Math.max(1e-9, db), 0, 1));
  return timing.tRunEnd + u * tBrake;
}

/** Evaluate path coordinate, frame and velocity at a loop-clock time. */
export function loopSnapshot(timing: LoopTiming, clock: number): LoopSnapshot {
  const { L, v0, dBrake: db, tBrake, tTurn } = timing;
  const wrapped = ((clock % timing.loopSeconds) + timing.loopSeconds) % timing.loopSeconds;
  const t = wrapped;
  const turnStep = (local: number) => clamp(Math.floor((local / tTurn) * TURN_FRAMES), 0, TURN_FRAMES - 1);
  if (t < timing.tAccelEnd) {
    const u = t / tBrake;
    const s = db * u * u;
    return { phase: 'accelRight', segment: 'right', frame: explorerDistanceToFrame('right', s), x: s - L / 2, s, velocity: v0 * u };
  }
  if (t < timing.tRunEnd) {
    const s = db + v0 * (t - timing.tAccelEnd);
    return { phase: 'runRight', segment: 'right', frame: explorerDistanceToFrame('right', s), x: s - L / 2, s, velocity: v0 };
  }
  if (t < timing.tDecelEnd) {
    const u = (t - timing.tRunEnd) / tBrake;
    const s = L - db * (1 - u) * (1 - u);
    return { phase: 'decelRight', segment: 'right', frame: explorerDistanceToFrame('right', s), x: s - L / 2, s, velocity: v0 * (1 - u) };
  }
  if (t < timing.tTurnLeftEnd) {
    return { phase: 'turnToLeft', segment: 'turn', frame: turnStep(t - timing.tDecelEnd), x: L / 2, s: L, velocity: 0 };
  }
  if (t < timing.tAccelLeftEnd) {
    const u = (t - timing.tTurnLeftEnd) / tBrake;
    const s = L - db * u * u;
    return { phase: 'accelLeft', segment: 'left', frame: explorerDistanceToFrame('left', L - s), x: s - L / 2, s, velocity: -v0 * u };
  }
  if (t < timing.tRunLeftEnd) {
    const s = L - db - v0 * (t - timing.tAccelLeftEnd);
    return { phase: 'runLeft', segment: 'left', frame: explorerDistanceToFrame('left', L - s), x: s - L / 2, s, velocity: -v0 };
  }
  if (t < timing.tDecelLeftEnd) {
    const u = (t - timing.tRunLeftEnd) / tBrake;
    const s = db * (1 - u) * (1 - u);
    return { phase: 'decelLeft', segment: 'left', frame: explorerDistanceToFrame('left', L - s), x: s - L / 2, s, velocity: -v0 * (1 - u) };
  }
  return {
    phase: 'turnToRight',
    segment: 'turn',
    frame: TURN_FRAMES - 1 - turnStep(t - timing.tDecelLeftEnd),
    x: -L / 2,
    s: 0,
    velocity: 0,
  };
}

/* -------------------------------------------------------------------------- */
/*  Shared driver: rAF + visibility + intersection + resize                    */
/* -------------------------------------------------------------------------- */

abstract class ExplorerDriver {
  protected readonly canvas: HTMLCanvasElement;
  protected readonly painter: ExplorerPainter;
  private raf = 0;
  private last = 0;
  private destroyed = false;
  private visible = true;
  private inView = true;
  private loaded = false;
  private io: IntersectionObserver | null = null;
  private ro: ResizeObserver | null = null;
  /** CSS px per logical canvas px (tracks the rendered element height). */
  protected scaleCss = 1;
  protected readonly segments: ExplorerSegment[];

  constructor(canvas: HTMLCanvasElement, segments: ExplorerSegment[]) {
    this.canvas = canvas;
    this.painter = new ExplorerPainter(canvas);
    this.segments = segments;
    this.visible = typeof document === 'undefined' ? true : !document.hidden;
  }

  /** Begin loading atlases, then start ticking once decoded. */
  async start(): Promise<void> {
    this.measure();
    this.visible = typeof document === 'undefined' ? true : !document.hidden;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility);
      window.addEventListener('resize', this.onResize);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      this.io = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          this.inView = entry ? entry.isIntersecting : true;
          this.sync();
        },
        { threshold: 0.01 },
      );
      this.io.observe(this.canvas);
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => {
        this.measure();
        this.onGeometry();
      });
      this.ro.observe(this.canvas);
    }
    this.ready(); // position/state before the first frame is painted
    const ok = await this.painter.load(this.segments);
    if (this.destroyed) return;
    if (ok) {
      this.loaded = true;
      this.onLoaded();
      this.canvas.dataset.explorerReady = 'true';
      this.sync();
    }
  }

  private onVisibility = () => {
    this.visible = !document.hidden;
    this.sync();
  };

  private onResize = () => {
    this.measure();
    this.onGeometry();
  };

  private sync(): void {
    const shouldRun = this.loaded && !this.destroyed && this.visible && this.inView;
    if (shouldRun && !this.raf) {
      this.last = 0;
      this.raf = requestAnimationFrame(this.tick);
    } else if (!shouldRun && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  private tick = (now: number) => {
    if (this.destroyed) return;
    if (!this.loaded || !this.visible || !this.inView) {
      this.raf = 0;
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
    let dt: number;
    if (this.last === 0) {
      this.last = now;
      dt = 0;
    } else {
      dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
      this.last = now;
    }
    this.step(dt);
  };

  protected measure(): number {
    const rect = this.canvas.getBoundingClientRect();
    const height = rect.height || this.canvas.clientHeight;
    if (height > 0) this.scaleCss = height / EXPLORER_CANVAS.h;
    return this.scaleCss;
  }

  destroy(): void {
    this.destroyed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.io?.disconnect();
    this.ro?.disconnect();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    if (typeof window !== 'undefined') window.removeEventListener('resize', this.onResize);
  }

  /** Apply layout/state before atlases resolve. */
  protected ready(): void {}
  /** First paint once atlases are decoded. */
  protected onLoaded(): void {}
  protected onGeometry(): void {}
  protected abstract step(dt: number): void;
}

/* -------------------------------------------------------------------------- */
/*  Out-and-back loop engine                                                   */
/* -------------------------------------------------------------------------- */

export class ExplorerLoopEngine extends ExplorerDriver {
  private readonly travelCss?: number;
  private readonly turnCycle?: number;
  private readonly liftLogical: number;
  private readonly speedScale: number;
  private readonly onState?: (snapshot: LoopSnapshot) => void;

  private timing: LoopTiming;
  private clock: number;
  private lastPaint = '';

  constructor(canvas: HTMLCanvasElement, options: {
    travelCss?: number;
    turnCycle?: number;
    liftLogical?: number;
    speedScale?: number;
    onState?: (snapshot: LoopSnapshot) => void;
  } = {}) {
    super(canvas, ['right', 'turn', 'left']);
    this.travelCss = options.travelCss;
    this.turnCycle = options.turnCycle;
    this.liftLogical = options.liftLogical ?? 0;
    this.speedScale = options.speedScale ?? 1;
    this.onState = options.onState;
    this.timing = this.measureTiming();
    // Start mid-path in the rightward cruise on the poster frame so the first
    // painted canvas frame is identical to the placeholder image.
    const s0 = clamp(
      (EXPLORER_POSTER_FRAME + 0.5) * EXPLORER_GAIT.perFrame,
      this.timing.dBrake,
      Math.max(this.timing.dBrake, this.timing.L - this.timing.dBrake),
    );
    this.clock = loopClockForS(this.timing, s0);
  }

  private measureTiming(): LoopTiming {
    this.measure();
    // One-way path length in logical px. Default: 360 logical px (≈161 CSS px
    // at the 92px poster size, ≈119 CSS px in the 68px landing hero).
    const L = this.travelCss && this.travelCss > 0 ? this.travelCss / this.scaleCss : 360;
    return createLoopTiming(L, { turnCycle: this.turnCycle, speedScale: this.speedScale });
  }

  protected override onGeometry(): void {
    const previousL = this.timing.L;
    const previous = loopSnapshot(this.timing, this.clock);
    const fraction = clamp(previous.s / previousL, 0, 1);
    this.timing = this.measureTiming();
    this.clock = loopClockForS(this.timing, fraction * this.timing.L);
    this.lastPaint = '';
  }

  protected override onLoaded(): void {
    this.step(0);
  }

  protected override ready(): void {
    // Before decode finishes, park the element at the path midpoint (dx = 0).
    this.canvas.style.transform = 'translate3d(0px, 0px, 0)';
  }

  private paint(): void {
    const { timing, clock } = this;
    const snapshot = loopSnapshot(timing, clock);
    const loops = Math.floor(clock / timing.loopSeconds);
    const yLogical = this.liftLogical > 0 ? -this.liftLogical * Math.sin((Math.PI * snapshot.s) / timing.L) : 0;
    const dxCss = snapshot.x * this.scaleCss;
    const dyCss = yLogical * this.scaleCss;
    const signature = `${snapshot.segment}:${snapshot.frame}:${dxCss.toFixed(2)}:${dyCss.toFixed(2)}:${snapshot.phase}`;
    if (signature === this.lastPaint) return;
    this.lastPaint = signature;
    this.painter.paint(snapshot.segment, snapshot.frame);
    this.canvas.style.transform = `translate3d(${dxCss.toFixed(2)}px, ${dyCss.toFixed(2)}px, 0)`;
    this.canvas.dataset.explorerPhase = snapshot.phase;
    this.canvas.dataset.explorerSegment = snapshot.segment;
    this.canvas.dataset.explorerFrame = String(snapshot.frame);
    this.canvas.dataset.explorerX = snapshot.x.toFixed(3);
    this.canvas.dataset.explorerY = yLogical.toFixed(2);
    this.canvas.dataset.explorerS = snapshot.s.toFixed(3);
    this.canvas.dataset.explorerPath = timing.L.toFixed(2);
    this.canvas.dataset.explorerVelocity = snapshot.velocity.toFixed(2);
    this.canvas.dataset.explorerLoops = String(loops);
    if (snapshot.segment === 'turn') {
      this.canvas.dataset.explorerFrameProgress = snapshot.frame.toFixed(4);
      this.canvas.dataset.explorerStride = '0';
    } else {
      const distance = snapshot.segment === 'right' ? snapshot.s : timing.L - snapshot.s;
      const stride = EXPLORER_GAIT.stride[snapshot.segment];
      this.canvas.dataset.explorerFrameProgress = trunc5(
        (distance / stride) * FRAMES_PER_CYCLE[snapshot.segment],
      );
      this.canvas.dataset.explorerStride = stride.toFixed(2);
    }
    this.onState?.(snapshot);
  }

  protected override step(dt: number): void {
    if (dt > 0) this.clock += dt;
    this.paint();
  }
}

/* -------------------------------------------------------------------------- */
/*  In-place gallop (mascot contexts with no travel)                           */
/* -------------------------------------------------------------------------- */

export class ExplorerIdleEngine extends ExplorerDriver {
  private readonly speedScale: number;
  private readonly onPaint?: () => void;
  private distance: number;
  private lastPaint = '';

  constructor(canvas: HTMLCanvasElement, options: { speedScale?: number; startFrame?: number; onPaint?: () => void } = {}) {
    super(canvas, ['right']);
    this.speedScale = options.speedScale ?? 1;
    this.onPaint = options.onPaint;
    this.distance = (options.startFrame ?? EXPLORER_POSTER_FRAME) * EXPLORER_GAIT.perFrame;
  }

  protected override onLoaded(): void {
    this.step(0);
  }

  protected override step(dt: number): void {
    this.distance += dt * EXPLORER_GAIT.speed * this.speedScale;
    const frame = explorerDistanceToFrame('right', this.distance);
    const key = String(frame);
    if (key === this.lastPaint) return;
    this.lastPaint = key;
    this.painter.paint('right', frame);
    this.onPaint?.();
    this.canvas.dataset.explorerPhase = 'idle';
    this.canvas.dataset.explorerSegment = 'right';
    this.canvas.dataset.explorerFrame = key;
    this.canvas.dataset.explorerDistance = this.distance.toFixed(2);
    this.canvas.dataset.explorerVelocity = (EXPLORER_GAIT.speed * this.speedScale).toFixed(2);
  }
}

/* -------------------------------------------------------------------------- */
/*  One-way journey (trail crossing, splash intro)                             */
/* -------------------------------------------------------------------------- */

export type JourneyOptions = {
  /** Travel vector in CSS px relative to the element's resting (start) spot. */
  dxCss: number;
  dyCss?: number;
  /** Optional fixed duration in seconds; otherwise natural gallop speed. */
  duration?: number;
  /** Speed multiplier over natural gait (changes cadence, never stride). */
  speedScale?: number;
  /** 'gait' starts from rest and brakes to a stop; 'linear' moves evenly. */
  ease?: 'gait' | 'linear';
  onProgress?: (snapshot: { progress: number; x: number; y: number; distanceLogical: number; velocity: number; done: boolean }) => void;
  onDone?: () => void;
};

export class ExplorerJourneyEngine extends ExplorerDriver {
  private readonly options: JourneyOptions & { dxCss: number; dyCss: number; ease: 'gait' | 'linear' };
  private readonly tBrake: number;
  private readonly v0: number;
  private readonly totalTime: number;
  private readonly distanceTotalLogical: number;
  private readonly distanceOffset: number;
  private elapsed = 0;
  private done = false;
  private lastPaint = '';

  constructor(canvas: HTMLCanvasElement, options: JourneyOptions) {
    super(canvas, ['right']);
    this.options = { ...options, dxCss: options.dxCss, dyCss: options.dyCss ?? 0, ease: options.ease ?? 'gait' };
    this.measure();
    const distanceCss = Math.hypot(options.dxCss, options.dyCss ?? 0);
    const distanceLogical = distanceCss / this.scaleCss;
    this.distanceTotalLogical = distanceLogical;
    this.distanceOffset = EXPLORER_POSTER_FRAME * EXPLORER_GAIT.perFrame;
    const naturalV = EXPLORER_GAIT.speed * (options.speedScale ?? 1);
    const maxBrake = Math.min(EXPLORER_GAIT.brakeSeconds, Math.max(0.12, distanceLogical / naturalV));
    if (options.duration && options.duration > 0) {
      // Fixed time: solve cruise speed so launch + cruise + brake fills it.
      this.tBrake = Math.min(maxBrake, options.duration / 3);
      this.v0 = distanceLogical / Math.max(0.001, options.duration - this.tBrake);
      this.totalTime = options.duration;
    } else {
      this.tBrake = maxBrake;
      this.v0 = naturalV;
      this.totalTime = distanceLogical / naturalV + maxBrake;
    }
  }

  /** Distance (logical px) covered and velocity at elapsed time t. */
  private distanceAt(t: number): { d: number; v: number } {
    const D = this.distanceTotalLogical;
    const total = this.totalTime;
    if (this.options.ease === 'linear') {
      const u = clamp(t / total, 0, 1);
      return { d: D * u, v: total > 0 ? D / total : 0 };
    }
    const tb = this.tBrake;
    const dBrake = (this.v0 * tb) / 2;
    if (t <= 0) return { d: 0, v: 0 };
    if (t < tb) {
      const u = t / tb;
      return { d: dBrake * u * u, v: this.v0 * u };
    }
    const tDecelStart = total - tb;
    if (t < tDecelStart) {
      return { d: dBrake + this.v0 * (t - tb), v: this.v0 };
    }
    if (t < total) {
      const u = clamp((t - tDecelStart) / tb, 0, 1);
      return { d: D - dBrake * (1 - u) * (1 - u), v: this.v0 * (1 - u) };
    }
    return { d: D, v: 0 };
  }

  protected override ready(): void {
    this.canvas.style.transform = 'translate3d(0px, 0px, 0)';
  }

  protected override onLoaded(): void {
    this.step(0);
  }

  private paint(): void {
    const { d, v } = this.distanceAt(this.elapsed);
    const u = this.totalTime > 0 ? clamp(this.elapsed / this.totalTime, 0, 1) : 1;
    const x = this.options.dxCss * u;
    const y = this.options.dyCss * u;
    const groundDistance = d + this.distanceOffset;
    const frame = explorerDistanceToFrame('right', groundDistance);
    const signature = `${frame}:${x.toFixed(2)}:${y.toFixed(2)}:${this.done}`;
    if (signature === this.lastPaint) return;
    this.lastPaint = signature;
    this.painter.paintDistance('right', groundDistance);
    this.canvas.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    this.canvas.dataset.explorerPhase = this.done ? 'arrived' : 'journey';
    this.canvas.dataset.explorerSegment = 'right';
    this.canvas.dataset.explorerFrame = String(frame);
    this.canvas.dataset.explorerDistance = groundDistance.toFixed(3);
    this.canvas.dataset.explorerVelocity = v.toFixed(2);
    this.canvas.dataset.explorerFrameProgress = trunc5(
      (groundDistance / EXPLORER_GAIT.stride.right) * FRAMES_PER_CYCLE.right,
    );
    this.canvas.dataset.explorerStride = EXPLORER_GAIT.stride.right.toFixed(2);
    this.options.onProgress?.({ progress: u, x, y, distanceLogical: d, velocity: v, done: this.done });
  }

  protected override step(dt: number): void {
    if (!this.done) {
      this.elapsed = Math.min(this.totalTime, this.elapsed + dt);
      if (this.elapsed >= this.totalTime - 1e-6) {
        this.elapsed = this.totalTime;
        this.done = true;
        this.paint();
        this.options.onDone?.();
        return;
      }
    }
    this.paint();
  }
}

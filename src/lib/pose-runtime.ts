/**
 * Runtime for the Pippin pose atlases (src/lib/pose-atlas.ts).
 *
 * - poseFrameAt: pure frame-index math for loop / once / once-then-loop / ping-pong.
 * - SharedPoseTicker: ONE requestAnimationFrame clock shared by every PoseSprite
 *   (no per-canvas rAF). It pauses when document.hidden and has no work left.
 * - loadPoseAtlas / preloadPoseAtlases: lazy atlas fetch + decode() so the first
 *   painted frame is never a blank or a fallback still.
 */
import { getPoseAtlas, type PoseAtlas, type PoseAtlasMode } from './pose-atlas.ts';

export type PoseFrameSample = {
  index: number;
  done: boolean;
  /** Loop cross-fade only: outgoing frame fading out while `index` fades in. */
  fromIndex?: number;
  /** Loop cross-fade only: weight of `index` in [0, 1]; `fromIndex` gets 1 - mix. */
  mix?: number;
};

function pingPongIndex(step: number, count: number): number {
  if (count <= 1) return 0;
  const period = 2 * count - 2;
  const position = ((step % period) + period) % period;
  return position < count ? position : period - position;
}

/**
 * Frame index and completion state for a pose clip.
 * - loop: wraps the full sequence (pingPong makes 0..N-1..1). With
 *   `crossFadeFrames > 0` the loop overlaps its last K frames with its first K
 *   frames so the wrap dissolves instead of snapping: the effective cycle is
 *   N-K frames and the first K steps blend tail frame N-K+m into head frame m
 *   with head weight (m+1)/K (every source frame still contributes).
 * - once: clamps on the last frame; `done` turns true after its full duration.
 * - once-then-loop: plays forward once (returns `done` from then on) and then
 *   repeats the loop sequence.
 */
export function poseFrameAt(
  elapsedMs: number,
  frameCount: number,
  frameMs: number,
  mode: PoseAtlasMode,
  options: { pingPong?: boolean; crossFadeFrames?: number } = {},
): PoseFrameSample {
  const count = Math.max(1, Math.floor(frameCount));
  const step = Math.max(1, frameMs);
  const pingPong = Boolean(options.pingPong);
  const elapsed = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);
  const raw = Math.floor(elapsed / step);

  if (mode === 'once') {
    return { index: Math.min(raw, count - 1), done: raw >= count };
  }
  if (mode === 'once-then-loop') {
    if (raw < count) {
      return { index: raw, done: false };
    }
    const after = raw - count;
    return { index: pingPong ? pingPongIndex(after, count) : after % count, done: true };
  }
  const requestedFade = Math.floor(options.crossFadeFrames ?? 0);
  const fade = pingPong ? 0 : Math.min(Math.max(0, requestedFade), Math.max(0, Math.floor((count - 1) / 2)));
  if (fade > 0) {
    const period = count - fade;
    const cycleIndex = raw % period;
    if (cycleIndex < fade) {
      const mix = (cycleIndex + 1) / fade;
      if (mix < 1) {
        return { index: cycleIndex, done: false, fromIndex: count - fade + cycleIndex, mix };
      }
      return { index: cycleIndex, done: false };
    }
    return { index: cycleIndex, done: false };
  }
  return { index: pingPong ? pingPongIndex(raw, count) : raw % count, done: false };
}

/* -------------------------------------------------------------------------- */
/* Shared ticker                                                              */
/* -------------------------------------------------------------------------- */

export type FrameScheduler = {
  request: (callback: (time: number) => void) => number;
  cancel: (id: number) => void;
};

export type PoseTickerTask = (now: number, dtMs: number) => void;

/** Testable shared rAF ticker: one scheduled frame for all subscribed sprites. */
export class SharedPoseTicker {
  private readonly scheduler: FrameScheduler;
  private readonly tasks = new Set<PoseTickerTask>();
  private raf = 0;
  private last = 0;
  private paused = false;

  constructor(scheduler: FrameScheduler) {
    this.scheduler = scheduler;
  }

  get running(): boolean {
    return this.raf !== 0;
  }

  get size(): number {
    return this.tasks.size;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  subscribe(task: PoseTickerTask): () => void {
    this.tasks.add(task);
    this.sync();
    return () => {
      if (!this.tasks.delete(task)) return;
      this.sync();
    };
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.cancelFrame();
      return;
    }
    this.last = 0;
    this.sync();
  }

  private sync(): void {
    const shouldRun = !this.paused && this.tasks.size > 0;
    if (shouldRun && !this.raf) {
      this.last = 0;
      this.raf = this.scheduler.request(this.onFrame);
    } else if (!shouldRun && this.raf) {
      this.cancelFrame();
    }
  }

  private cancelFrame(): void {
    if (!this.raf) return;
    this.scheduler.cancel(this.raf);
    this.raf = 0;
  }

  private onFrame = (now: number): void => {
    if (this.paused || this.tasks.size === 0) {
      this.raf = 0;
      return;
    }
    const dt = this.last === 0 ? 0 : Math.min(50, Math.max(0, now - this.last));
    this.last = now;
    this.raf = this.scheduler.request(this.onFrame);
    for (const task of [...this.tasks]) task(now, dt);
  };
}

const browserScheduler: FrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (id) => cancelAnimationFrame(id),
};

export const poseTicker = new SharedPoseTicker(browserScheduler);

if (typeof document !== 'undefined') {
  const syncVisibility = () => poseTicker.setPaused(document.hidden);
  syncVisibility();
  document.addEventListener('visibilitychange', syncVisibility);
}

/* -------------------------------------------------------------------------- */
/* Atlas texture loader (lazy fetch + decode off the first-paint path)         */
/* -------------------------------------------------------------------------- */

export type PoseAtlasTexture = {
  source: CanvasImageSource;
  width: number;
  height: number;
};

const atlasCache = new Map<string, Promise<PoseAtlasTexture>>();

async function decodeAtlasImage(image: HTMLImageElement): Promise<PoseAtlasTexture> {
  // createImageBitmap decodes the WebP without a main-thread image decode when
  // the sprite later draws; drawing the raw <img> into canvas triggered a
  // synchronous 60-70 ms decode("LazyPixelRef") on the first frame.
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(image);
      return { source: bitmap, width: bitmap.width, height: bitmap.height };
    } catch {
      // fall through to the canvas-copy path
    }
  }
  if (typeof image.decode === 'function') {
    try {
      await image.decode();
    } catch {
      // still try a synchronous canvas copy below
    }
  }
  const sheet = document.createElement('canvas');
  sheet.width = image.naturalWidth || image.width;
  sheet.height = image.naturalHeight || image.height;
  const context = sheet.getContext('2d');
  if (context) context.drawImage(image, 0, 0);
  return { source: sheet, width: sheet.width, height: sheet.height };
}

function requestPoseAtlas(atlas: PoseAtlas): Promise<PoseAtlasTexture> {
  let pending: Promise<PoseAtlasTexture>;
  pending = new Promise<PoseAtlasTexture>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      void decodeAtlasImage(image).then(resolve, reject);
    };
    image.onerror = () => {
      // Only clear the cache entry this request owns; a concurrent reload may
      // already have replaced it with a newer request.
      if (atlasCache.get(atlas.pose) === pending) atlasCache.delete(atlas.pose);
      reject(new Error(`pose atlas failed: ${atlas.pose}`));
    };
    image.src = atlas.file;
  });
  atlasCache.set(atlas.pose, pending);
  return pending;
}

export function loadPoseAtlas(atlas: PoseAtlas): Promise<PoseAtlasTexture> {
  return atlasCache.get(atlas.pose) ?? requestPoseAtlas(atlas);
}

/**
 * Fetch and decode a fresh texture for a pose that failed to paint. The previous
 * texture is deliberately NOT closed: other PoseSprite instances may still be
 * displaying it, and ImageBitmap.close()/detachment would blank every one of
 * them. Sprites that need the new texture swap to it on their own next commit;
 * existing sprites keep their old reference until then.
 */
export function reloadPoseAtlas(atlas: PoseAtlas): Promise<PoseAtlasTexture> {
  return requestPoseAtlas(atlas);
}

export async function preloadPoseAtlases(poses: string[]): Promise<boolean> {
  try {
    const atlases = poses
      .map((pose) => getPoseAtlas(pose))
      .filter((atlas): atlas is PoseAtlas => Boolean(atlas));
    await Promise.all(atlases.map((atlas) => loadPoseAtlas(atlas)));
    return true;
  } catch {
    return false;
  }
}

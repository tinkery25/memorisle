import { motion } from 'framer-motion';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PoseAtlas, PoseAtlasMode } from '@/lib/pose-atlas';
import { loadPoseAtlas, poseFrameAt, poseTicker, reloadPoseAtlas, type PoseAtlasTexture } from '@/lib/pose-runtime';
import { useReducedMotion } from '@/lib/use-reduced-motion';

type FrameBlend = { fromIndex: number; mix: number };
type FrameSample = { index: number; blend?: FrameBlend; blendKey: string };

/**
 * Atlas sprite for one Pippin pose.
 *
 * One shared rAF ticker drives every sprite (src/lib/pose-runtime.ts). The
 * atlas is fetched and decoded before the canvas is revealed; while loading
 * the box keeps its exact aspect/position and shows nothing (never the
 * previous still). Reduced motion renders the proposed poster frame instead.
 * `active` pauses/resumes poses and restarts once poses from frame 0; off-screen
 * and document.hidden pause playback.
 *
 * Painting is atomic: every frame (including loop-seam cross-fades) is
 * composited into an off-screen staging canvas first. Only a complete draw is
 * copied over the visible canvas with `copy`, so the previous frame stays on
 * screen if a texture draw fails. A failed draw asks the loader for a fresh
 * texture without closing the shared one, then repaints the latest frame.
 *
 * Once poses optionally replay after `replayEveryMs` while visible, and can be
 * restarted immediately by incrementing `replaySignal` (used by tap/click).
 */
export function PoseSprite({
  atlas,
  mode = atlas.mode,
  className = '',
  label,
  active = true,
  speed = 1,
  onDone,
  replayEveryMs,
  replaySignal = 0,
}: {
  atlas: PoseAtlas;
  /** Playback mode; defaults to the mode authored in pose-atlas metadata. */
  mode?: PoseAtlasMode;
  className?: string;
  /** Accessible name; omit for decorative instances (aria-hidden). */
  label?: string;
  active?: boolean;
  speed?: number;
  onDone?: () => void;
  /** Once mode only: after finishing, wait this long before replaying from frame 0 while visible. */
  replayEveryMs?: number;
  /** Once mode only: increment to restart immediately from frame 0 while visible. */
  replaySignal?: number;
}) {
  const reducedMotion = useReducedMotion();
  const [texture, setTexture] = useState<PoseAtlasTexture | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState(true);
  const [finished, setFinished] = useState(false);
  const [completedOnce, setCompletedOnce] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stagingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const elapsedRef = useRef(0);
  const lastIndexRef = useRef(-1);
  const lastBlendRef = useRef('');
  const lastSampleRef = useRef<FrameSample>({ index: 0, blendKey: '' });
  const doneNotifiedRef = useRef(false);
  const wasActiveRef = useRef(active);
  const activeRef = useRef(active);
  const inViewRef = useRef(inView);
  const speedRef = useRef(speed);
  const onDoneRef = useRef(onDone);
  const readyRef = useRef(false);
  const mountedRef = useRef(true);
  const reloadPendingRef = useRef(false);
  const reloadRequestRef = useRef(0);
  const reloadTimerRef = useRef<number | null>(null);
  const lastReplaySignalRef = useRef(replaySignal);
  const drawRef = useRef<(index: number, blend?: FrameBlend) => boolean>(() => false);
  activeRef.current = active;
  inViewRef.current = inView;
  speedRef.current = speed;
  onDoneRef.current = onDone;

  const cancelScheduledReload = useCallback(() => {
    if (reloadTimerRef.current !== null) {
      window.clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reloadRequestRef.current += 1;
      cancelScheduledReload();
    };
  }, [cancelScheduledReload]);

  useEffect(() => {
    let alive = true;
    reloadRequestRef.current += 1;
    reloadPendingRef.current = false;
    cancelScheduledReload();
    readyRef.current = false;
    setTexture(null);
    setLoadFailed(false);
    setReady(false);
    setFinished(false);
    setCompletedOnce(false);
    setReloadCount(0);
    elapsedRef.current = 0;
    lastIndexRef.current = -1;
    lastBlendRef.current = '';
    lastSampleRef.current = { index: 0, blendKey: '' };
    doneNotifiedRef.current = false;
    lastReplaySignalRef.current = replaySignal;
    loadPoseAtlas(atlas)
      .then((loaded) => {
        if (alive) setTexture(loaded);
      })
      .catch(() => {
        if (alive) setLoadFailed(true);
      });
    return () => {
      alive = false;
    };
    // replaySignal is intentionally read only at load time; the dedicated
    // effect below handles later increments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atlas, cancelScheduledReload]);

  const requestTextureReload = useCallback(() => {
    if (!mountedRef.current || reloadPendingRef.current) return;
    reloadPendingRef.current = true;
    setReloadCount((count) => count + 1);
    const requestId = ++reloadRequestRef.current;
    const begin = () => {
      reloadTimerRef.current = null;
      if (!mountedRef.current || requestId !== reloadRequestRef.current) return;
      reloadPoseAtlas(atlas)
        .then((next) => {
          if (!mountedRef.current || requestId !== reloadRequestRef.current) return;
          // Keep the pending guard up until the layout effect commits the new
          // texture, so a tick cannot race the old broken source in between.
          setTexture(next);
        })
        .catch(() => {
          if (!mountedRef.current || requestId !== reloadRequestRef.current) return;
          if (!readyRef.current) {
            // Never revealed a frame: fall back to the poster instead of a blank box.
            reloadPendingRef.current = false;
            setLoadFailed(true);
            return;
          }
          // Keep the last good frame visible and retry with a short backoff.
          reloadTimerRef.current = window.setTimeout(begin, 1000);
        });
    };
    // Let the current tick unwind before starting network work; the visible
    // canvas stays untouched meanwhile.
    reloadTimerRef.current = window.setTimeout(begin, 40);
  }, [atlas]);

  const paintFrame = useCallback(
    (index: number, blend?: FrameBlend): boolean => {
      const canvas = canvasRef.current;
      const root = rootRef.current;
      if (!canvas || !root || !texture || reloadPendingRef.current) return false;
      const frameAt = (at: number) => atlas.frames[Math.max(0, Math.min(atlas.frames.length - 1, at))];
      const frame = frameAt(index);
      if (!frame) return false;
      const visible = canvas.getContext('2d');
      if (!visible) return false;

      let staging = stagingCanvasRef.current;
      if (!staging) {
        staging = document.createElement('canvas');
        stagingCanvasRef.current = staging;
      }
      if (staging.width !== canvas.width) staging.width = canvas.width;
      if (staging.height !== canvas.height) staging.height = canvas.height;
      const context = staging.getContext('2d');
      if (!context) return false;

      const blending = Boolean(blend && blend.mix > 0 && blend.mix < 1);
      try {
        // Composite the whole frame off-screen first. Nothing touches the
        // visible canvas until both cross-fade draws have succeeded.
        context.save();
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.globalAlpha = 1;
        context.globalCompositeOperation = 'source-over';
        context.clearRect(0, 0, staging.width, staging.height);
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        const drawFrame = (entry: NonNullable<typeof frame>) => {
          context.drawImage(
            texture.source,
            entry.x,
            entry.y,
            entry.w,
            entry.h,
            atlas.anchor.x + entry.ox,
            atlas.anchor.y + entry.oy,
            entry.w,
            entry.h,
          );
        };
        if (blending && blend) {
          // Loop-seam cross-fade: outgoing tail frame at full opacity, incoming
          // head frame dissolved over it. Every packed frame still plays.
          const tail = frameAt(blend.fromIndex);
          if (tail) drawFrame(tail);
          context.globalAlpha = blend.mix;
        }
        drawFrame(frame);
        context.globalAlpha = 1;
        context.restore();
      } catch {
        try {
          context.restore();
        } catch {
          // ignore a mismatched restore; the staging canvas is never shown
        }
        requestTextureReload();
        return false;
      }

      try {
        // `copy` replaces the whole visible bitmap in one draw call and, if it
        // throws, leaves the previous frame untouched. No clearRect on the
        // visible canvas, so there is no blank intermediate state.
        visible.save();
        visible.setTransform(1, 0, 0, 1, 0, 0);
        visible.globalAlpha = 1;
        visible.globalCompositeOperation = 'copy';
        visible.drawImage(staging, 0, 0);
        visible.restore();
      } catch {
        try {
          visible.restore();
        } catch {
          // ignore
        }
        requestTextureReload();
        return false;
      }

      canvas.dataset.poseFrame = String(frame.src);
      root.dataset.poseFrame = String(frame.src);
      if (blending && blend) {
        const label = `${blend.fromIndex}:${blend.mix.toFixed(3)}`;
        canvas.dataset.poseBlend = label;
        root.dataset.poseBlend = label;
      } else {
        delete canvas.dataset.poseBlend;
        delete root.dataset.poseBlend;
      }
      return true;
    },
    [atlas, texture, requestTextureReload],
  );
  drawRef.current = paintFrame;

  // Draw frame 0 and reveal the canvas in the same layout pass the texture
  // loads. A replacement texture (after a failed draw) repaints the latest
  // requested sample instead of jumping the clip back to the start.
  useLayoutEffect(() => {
    if (!texture || reducedMotion) return;
    if (readyRef.current) {
      reloadPendingRef.current = false;
      const latest = lastSampleRef.current;
      if (paintFrame(latest.index, latest.blend)) {
        lastIndexRef.current = latest.index;
        lastBlendRef.current = latest.blendKey;
      }
      return;
    }
    lastIndexRef.current = 0;
    lastBlendRef.current = '';
    lastSampleRef.current = { index: 0, blendKey: '' };
    const painted = paintFrame(0);
    if (painted) {
      readyRef.current = true;
      setReady(true);
    }
  }, [texture, paintFrame, reducedMotion]);

  // IntersectionObserver: off-screen sprites unsubscribe from the ticker (pause).
  useEffect(() => {
    if (reducedMotion || loadFailed) return undefined;
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        setInView(entry ? entry.isIntersecting : true);
      },
      { threshold: 0.01 },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, [reducedMotion, loadFailed]);

  // Active transitions: once poses restart from frame 0; loop poses resume where
  // they paused. Also mirror the state to data attributes for tests/devtools.
  useLayoutEffect(() => {
    const wasActive = wasActiveRef.current;
    wasActiveRef.current = active;
    if (reducedMotion) return;
    if (active && !wasActive && mode !== 'loop') {
      elapsedRef.current = 0;
      doneNotifiedRef.current = false;
      setFinished(false);
      setCompletedOnce(false);
      lastSampleRef.current = { index: 0, blendKey: '' };
      if (texture && paintFrame(0)) {
        lastIndexRef.current = 0;
        lastBlendRef.current = '';
      }
    }
    if (rootRef.current) rootRef.current.dataset.poseActive = active ? 'true' : 'false';
  }, [active, mode, texture, paintFrame, reducedMotion]);

  const restartOnce = useCallback(() => {
    if (mode !== 'once' || reducedMotion || !texture || !activeRef.current || !inViewRef.current) return;
    elapsedRef.current = 0;
    doneNotifiedRef.current = false;
    lastSampleRef.current = { index: 0, blendKey: '' };
    setFinished(false);
    setCompletedOnce(false);
    if (paintFrame(0)) {
      lastIndexRef.current = 0;
      lastBlendRef.current = '';
    }
  }, [mode, reducedMotion, texture, paintFrame]);

  // Manual replay (tap/click): only once poses respond, and only while visible.
  useEffect(() => {
    if (replaySignal === lastReplaySignalRef.current) return;
    lastReplaySignalRef.current = replaySignal;
    restartOnce();
  }, [replaySignal, restartOnce]);

  // Timed replay for once poses: the timer only runs while the sprite is
  // active and intersecting the viewport, so an off-screen sprite never
  // replays and a returned sprite gets a fresh interval.
  useEffect(() => {
    if (mode !== 'once' || reducedMotion || !finished || !ready || !active || !inView) return undefined;
    const delay = replayEveryMs;
    if (delay === undefined || !Number.isFinite(delay) || delay <= 0) return undefined;
    const timer = window.setTimeout(() => {
      restartOnce();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [mode, reducedMotion, finished, ready, active, inView, replayEveryMs, restartOnce]);

  // Subscription to the single shared rAF ticker. Paused when inactive, hidden
  // (ticker-level pause), off-screen, still loading, or a once clip is finished.
  useEffect(() => {
    if (reducedMotion || !texture || !ready || !active || !inView) return undefined;
    if (mode === 'once' && finished) return undefined;
    const tick = (_now: number, dtMs: number) => {
      if (!activeRef.current) return;
      elapsedRef.current += dtMs * Math.max(0, speedRef.current);
      const sample = poseFrameAt(elapsedRef.current, atlas.frames.length, atlas.frameMs, mode, {
        pingPong: atlas.pingPong,
        crossFadeFrames: atlas.crossFadeFrames,
      });
      const blend =
        sample.fromIndex !== undefined && (sample.mix ?? 1) < 1
          ? { fromIndex: sample.fromIndex, mix: sample.mix ?? 0 }
          : undefined;
      const blendKey = blend ? `${blend.fromIndex}:${blend.mix.toFixed(4)}` : '';
      lastSampleRef.current = { index: sample.index, blend, blendKey };
      if (sample.index !== lastIndexRef.current || blendKey !== lastBlendRef.current) {
        // Commit the painted sample only when the draw succeeded; a failed
        // frame stays pending and is repainted after the texture reloads.
        if (drawRef.current(sample.index, blend)) {
          lastIndexRef.current = sample.index;
          lastBlendRef.current = blendKey;
        }
      }
      if (sample.done && !doneNotifiedRef.current) {
        doneNotifiedRef.current = true;
        setCompletedOnce(true);
        onDoneRef.current?.();
        if (mode === 'once') setFinished(true);
      }
    };
    return poseTicker.subscribe(tick);
  }, [active, atlas, finished, mode, texture, inView, ready, reducedMotion]);

  const aspectStyle = { aspectRatio: `${atlas.canvas.w} / ${atlas.canvas.h}` };

  if (reducedMotion || loadFailed) {
    return (
      <img
        src={atlas.poster}
        alt={label ?? ''}
        role={label ? 'img' : undefined}
        aria-hidden={label ? undefined : true}
        draggable={false}
        decoding="async"
        data-pose-poster={atlas.pose}
        className={`panda panda--${atlas.pose} select-none object-contain ${className}`}
        style={aspectStyle}
      />
    );
  }

  const ariaProps = label ? { role: 'img' as const, 'aria-label': label } : { 'aria-hidden': true as const };

  return (
    <div
      ref={rootRef}
      {...ariaProps}
      data-pose-atlas={atlas.pose}
      data-pose-active={active ? 'true' : 'false'}
      data-pose-done={completedOnce ? 'true' : 'false'}
      data-pose-reloads={reloadCount}
      data-pose-anchor-x={atlas.anchor.x}
      data-pose-anchor-y={atlas.anchor.y}
      data-pose-canvas-w={atlas.canvas.w}
      data-pose-canvas-h={atlas.canvas.h}
      className={`panda panda--${atlas.pose} pose-sprite relative select-none ${className}`}
      style={aspectStyle}
    >
      {atlas.glow === 'warm' && (
        <motion.div
          aria-hidden
          data-testid="pose-glow"
          className="pointer-events-none absolute"
          style={{
            // Oversized box gives the gradient room to fade to zero before any
            // edge; closest-side reaches transparent at 86% of the nearest box
            // edge (right/left/above/below), so no rectangular seam can show.
            inset: '-28%',
            background:
              'radial-gradient(ellipse closest-side at 50% 50%, rgba(255, 210, 120, 0.58) 0%, rgba(255, 184, 88, 0.30) 38%, rgba(255, 160, 70, 0.10) 65%, rgba(255, 160, 70, 0) 86%)',
          }}
          initial={false}
          animate={{ opacity: active ? 1 : 0 }}
          transition={
            reducedMotion ? { duration: 0 } : { duration: active ? 0.45 : 0.4, ease: active ? 'easeOut' : 'easeIn' }
          }
        />
      )}
      <canvas
        ref={canvasRef}
        width={atlas.canvas.w}
        height={atlas.canvas.h}
        data-pose-canvas={atlas.pose}
        className="pose-atlas-canvas relative z-10 block h-full w-full select-none object-contain"
        style={{ opacity: ready ? 1 : 0 }}
        aria-hidden
      />
    </div>
  );
}

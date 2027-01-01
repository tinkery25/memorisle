import { motion } from 'framer-motion';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PoseAtlas, PoseAtlasMode } from '@/lib/pose-atlas';
import { loadPoseAtlas, poseFrameAt, poseTicker, type PoseAtlasTexture } from '@/lib/pose-runtime';
import { useReducedMotion } from '@/lib/use-reduced-motion';

/**
 * Atlas sprite for one Pippin pose.
 *
 * One shared rAF ticker drives every sprite (src/lib/pose-runtime.ts). The
 * atlas is fetched and decoded before the canvas is revealed; while loading
 * the box keeps its exact aspect/position and shows nothing (never the
 * previous still). Reduced motion renders the proposed poster frame instead.
 * `active` pauses/resumes loop poses and restarts once poses from frame 0;
 * off-screen and document.hidden pause playback.
 */
export function PoseSprite({
  atlas,
  mode = atlas.mode,
  className = '',
  label,
  active = true,
  speed = 1,
  onDone,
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
}) {
  const reducedMotion = useReducedMotion();
  const [texture, setTexture] = useState<PoseAtlasTexture | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState(true);
  const [finished, setFinished] = useState(false);
  const [completedOnce, setCompletedOnce] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const elapsedRef = useRef(0);
  const lastIndexRef = useRef(-1);
  const lastBlendRef = useRef('');
  const doneNotifiedRef = useRef(false);
  const wasActiveRef = useRef(active);
  const activeRef = useRef(active);
  const speedRef = useRef(speed);
  const onDoneRef = useRef(onDone);
  const drawRef = useRef<(index: number, blend?: { fromIndex: number; mix: number }) => void>(() => {});
  activeRef.current = active;
  speedRef.current = speed;
  onDoneRef.current = onDone;

  useEffect(() => {
    let alive = true;
    setTexture(null);
    setLoadFailed(false);
    setReady(false);
    setFinished(false);
    setCompletedOnce(false);
    elapsedRef.current = 0;
    lastIndexRef.current = -1;
    lastBlendRef.current = '';
    doneNotifiedRef.current = false;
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
  }, [atlas]);

  const paintFrame = useCallback(
    (index: number, blend?: { fromIndex: number; mix: number }) => {
      const canvas = canvasRef.current;
      const root = rootRef.current;
      if (!canvas || !root || !texture) return;
      const frameAt = (at: number) => atlas.frames[Math.max(0, Math.min(atlas.frames.length - 1, at))];
      const frame = frameAt(index);
      if (!frame) return;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.clearRect(0, 0, canvas.width, canvas.height);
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
      const blending = Boolean(blend && blend.mix > 0 && blend.mix < 1);
      if (blending && blend) {
        // Loop-seam cross-fade: outgoing tail frame at full opacity, incoming
        // head frame dissolved over it. Every packed frame still plays.
        const tail = frameAt(blend.fromIndex);
        if (tail) drawFrame(tail);
        context.globalAlpha = blend.mix;
      }
      drawFrame(frame);
      context.globalAlpha = 1;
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
    },
    [atlas, texture],
  );
  drawRef.current = paintFrame;

  // Draw frame 0 and reveal the canvas in the same layout pass the texture loads.
  useLayoutEffect(() => {
    if (!texture || reducedMotion) return;
    lastIndexRef.current = 0;
    lastBlendRef.current = '';
    paintFrame(0);
    setReady(true);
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
      lastIndexRef.current = 0;
      lastBlendRef.current = '';
      if (texture) paintFrame(0);
    }
    if (rootRef.current) rootRef.current.dataset.poseActive = active ? 'true' : 'false';
  }, [active, mode, texture, paintFrame, reducedMotion]);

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
      if (sample.index !== lastIndexRef.current || blendKey !== lastBlendRef.current) {
        lastIndexRef.current = sample.index;
        lastBlendRef.current = blendKey;
        drawRef.current(sample.index, blend);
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

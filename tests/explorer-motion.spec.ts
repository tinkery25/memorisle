import { expect, test } from '@playwright/test';

type HeroSample = {
  t: number;
  dt: number;
  phase: string;
  seg: string;
  frame: number;
  x: number;
  y: number;
  s: number;
  path: number;
  stride: number;
  fp: number;
  vel: number;
  loops: number;
  rect: [number, number, number, number];
};

const FRAMES_PER_CYCLE: Record<string, number> = { right: 8, left: 12 };

/**
 * Samples the landing hero's explorer loop for 15 seconds inside the page:
 * every requestAnimationFrame tick is recorded together with the engine's
 * published telemetry, plus any long tasks reported by PerformanceObserver.
 */
async function recordHero(page: import('@playwright/test').Page, ms: number) {
  return page.evaluate(
    (durationMs) =>
      new Promise<{
        frames: HeroSample[];
        longTasks: Array<{ start: number; duration: number }>;
        duration: number;
        canvasHeight: number;
        canvasWidth: number;
        card: { x: number; y: number; w: number; h: number };
        bitmap: { w: number; h: number };
      }>((resolve) => {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="explorer-loop"]');
        const card = canvas?.closest('[aria-label^="Illustration of an example Memorisle map"]');
        if (!canvas || !card) throw new Error('explorer loop or hero card missing');
        const frames: HeroSample[] = [];
        const longTasks: Array<{ start: number; duration: number }> = [];
        let observer: PerformanceObserver | null = null;
        try {
          observer = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) longTasks.push({ start: entry.startTime, duration: entry.duration });
          });
          observer.observe({ entryTypes: ['longtask'] });
        } catch {
          observer = null;
        }
        const start = performance.now();
        let previous = start;
        const tick = (now: number) => {
          const d = canvas.dataset;
          const r = canvas.getBoundingClientRect();
          frames.push({
            t: now - start,
            dt: now - previous,
            phase: d.explorerPhase ?? '',
            seg: d.explorerSegment ?? '',
            frame: Number(d.explorerFrame ?? -1),
            x: Number(d.explorerX ?? 0),
            y: Number(d.explorerY ?? 0),
            s: Number(d.explorerS ?? 0),
            path: Number(d.explorerPath ?? 0),
            stride: Number(d.explorerStride ?? 0),
            fp: Number(d.explorerFrameProgress ?? 0),
            vel: Number(d.explorerVelocity ?? 0),
            loops: Number(d.explorerLoops ?? 0),
            rect: [r.x, r.y, r.width, r.height],
          });
          previous = now;
          if (now - start < durationMs) {
            requestAnimationFrame(tick);
            return;
          }
          observer?.disconnect();
          const cr = card.getBoundingClientRect();
          resolve({
            frames,
            longTasks,
            duration: now - start,
            canvasHeight: r.height,
            canvasWidth: r.width,
            card: { x: cr.x, y: cr.y, w: cr.width, h: cr.height },
            bitmap: { w: canvas.width, h: canvas.height },
          });
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

type Metrics = {
  vsyncFrames: number;
  fps: number;
  droppedFrames: number;
  droppedPct: number;
  p95Dt: number;
  maxDt: number;
  longTasks: number;
  longestTaskMs: number;
  slipMaxPct: number;
  slipMeanPct: number;
  slipSamples: number;
  cruiseSlipMaxPct: number;
  turnSamples: number;
  turnMaxDriftLogical: number;
  turnRuns: Array<{ phase: string; frames: number[]; validSteps: boolean }>;
  phaseCounts: Record<string, number>;
  formulaMismatches: number;
  canvasInsideCard: boolean;
  loops: number;
  canvasHeight: number;
  logicalPath: number;
};

/** Reduce the raw 60 fps samples into the acceptance numbers. */
function analyse(rec: Awaited<ReturnType<typeof recordHero>>): Metrics {
  const { frames, longTasks, duration, canvasHeight, card } = rec;
  const scale = canvasHeight / 206; // CSS px per logical px
  const dts = frames.slice(2).map((f) => f.dt);
  const dropped = dts.filter((dt) => dt > 25).length;
  const sorted = [...dts].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  const maxDt = sorted[sorted.length - 1] ?? 0;
  const fps = ((frames.length - 1) / duration) * 1000;

  let slipMax = 0;
  let slipSum = 0;
  let slipN = 0;
  let cruiseSlipMax = 0;
  let formulaMismatches = 0;
  let turnSamples = 0;
  let turnDrift = 0;
  let turnRun: { phase: string; frames: number[]; validSteps: boolean } | null = null;
  const turnRuns: Array<{ phase: string; frames: number[]; validSteps: boolean }> = [];
  const phaseCounts: Record<string, number> = {};
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 1; i < frames.length; i += 1) {
    const a = frames[i - 1];
    const b = frames[i];
    const dt = (b.t - a.t) / 1000;
    if (dt <= 0) continue;
    if (b.phase) phaseCounts[b.phase] = (phaseCounts[b.phase] ?? 0) + 1;
    for (const r of [a.rect, b.rect]) {
      minX = Math.min(minX, r[0]);
      maxX = Math.max(maxX, r[0] + r[2]);
      minY = Math.min(minY, r[1]);
      maxY = Math.max(maxY, r[1] + r[3]);
    }
    // The drawn frame must always equal floor(frameProgress) % framesPerCycle.
    if (b.seg === 'right' || b.seg === 'left') {
      const n = FRAMES_PER_CYCLE[b.seg];
      const expected = ((Math.floor(b.fp) % n) + n) % n;
      if (expected !== b.frame) formulaMismatches += 1;
    }
    if (b.seg === 'turn') {
      turnSamples += 1;
      if (a.seg === 'turn') turnDrift = Math.max(turnDrift, Math.abs(b.x - a.x));
      if (a.seg !== 'turn' || a.phase !== b.phase || !turnRun || turnRun.phase !== b.phase) {
        turnRun = { phase: b.phase, frames: [b.frame], validSteps: true };
        turnRuns.push(turnRun);
      } else {
        // Forward turns step 0 -> 5, reverse turns step 5 -> 0; a dropped
        // sample may skip a frame but must never step backwards.
        const dir = b.phase === 'turnToLeft' ? 1 : -1;
        const delta = (((b.frame - a.frame) * dir) % 6 + 6) % 6;
        const maxStep = Math.floor(dt / 0.1) + 1;
        if (delta > maxStep) turnRun.validSteps = false;
        if (turnRun.frames[turnRun.frames.length - 1] !== b.frame) turnRun.frames.push(b.frame);
      }
      continue;
    }
    if (a.seg !== b.seg) continue;
    if (b.seg !== 'right' && b.seg !== 'left') continue;
    const groundLogical = Math.abs(b.x - a.x);
    const dfp = b.fp - a.fp;
    if (groundLogical <= 0 || dfp <= 0 || b.stride <= 0) continue;
    const framesPerCycle = FRAMES_PER_CYCLE[b.seg];
    const cycleRate = dfp / framesPerCycle / dt;
    const groundSpeedCss = (groundLogical / dt) * scale;
    const strideCss = b.stride * scale;
    const slip = Math.abs(groundSpeedCss / (strideCss * cycleRate) - 1) * 100;
    slipMax = Math.max(slipMax, slip);
    slipSum += slip;
    slipN += 1;
    if (b.phase.startsWith('run')) cruiseSlipMax = Math.max(cruiseSlipMax, slip);
  }

  const inside =
    minX >= card.x - 1 && maxX <= card.x + card.w + 1 && minY >= card.y - 1 && maxY <= card.y + card.h + 1;

  return {
    vsyncFrames: frames.length,
    fps,
    droppedFrames: dropped,
    droppedPct: (dropped / Math.max(1, dts.length)) * 100,
    p95Dt: p95,
    maxDt,
    longTasks: longTasks.length,
    longestTaskMs: longTasks.reduce((m, t) => Math.max(m, t.duration), 0),
    slipMaxPct: slipMax,
    slipMeanPct: slipN ? slipSum / slipN : 0,
    slipSamples: slipN,
    cruiseSlipMaxPct: cruiseSlipMax,
    turnSamples,
    turnMaxDriftLogical: turnDrift,
    turnRuns,
    phaseCounts,
    formulaMismatches,
    canvasInsideCard: inside,
    loops: frames[frames.length - 1]?.loops ?? 0,
    canvasHeight,
    logicalPath: frames[frames.length - 1]?.path ?? 0,
  };
}

test('landing hero: 15s gallop at 60fps has no long tasks, no foot slip, and stays inside its card', async ({ page }) => {
  test.setTimeout(75_000);
  await page.goto('/');
  const loop = page.getByTestId('explorer-loop');
  await loop.scrollIntoViewIfNeeded();
  await expect(loop).toHaveAttribute('data-explorer-ready', 'true');
  // Let the first frames settle, then record 15 seconds of the hero loop.
  await page.waitForTimeout(400);
  const recorded = await recordHero(page, 15_000);
  const m = analyse(recorded);
  console.log('EXPLORER_HERO_15S', JSON.stringify(m, null, 2));
  console.log('EXPLORER_HERO_CARD', JSON.stringify(recorded.card), 'BITMAP', JSON.stringify(recorded.bitmap));

  // Smoothness: 60fps rAF cadence with no long tasks. The dropped-vsync
  // budget is lenient because headless VMs occasionally miss a compositor
  // tick; the measured values are logged above for the acceptance report.
  expect(m.fps).toBeGreaterThan(54);
  expect(m.droppedPct).toBeLessThan(5);
  expect(m.longTasks).toBe(0);
  // Foot slip within 5% everywhere, and the frame index follows the distance formula.
  expect(m.slipSamples).toBeGreaterThan(400);
  expect(m.slipMaxPct).toBeLessThan(5);
  expect(m.cruiseSlipMaxPct).toBeLessThan(5);
  expect(m.formulaMismatches).toBe(0);
  // The turn pivots in place and plays the drawn 6-frame clip forwards then backwards.
  expect(m.turnSamples).toBeGreaterThan(20);
  expect(m.turnMaxDriftLogical).toBeLessThan(0.02);
  const forwardRuns = m.turnRuns.filter((run) => run.phase === 'turnToLeft');
  const backwardRuns = m.turnRuns.filter((run) => run.phase === 'turnToRight');
  expect(forwardRuns.length).toBeGreaterThanOrEqual(2);
  expect(backwardRuns.length).toBeGreaterThanOrEqual(2);
  for (const run of [...forwardRuns, ...backwardRuns]) {
    expect(run.validSteps).toBe(true);
  }
  // A run can be cut off by the end of the 15 s sampling window; at least two
  // complete runs of each direction must show the full ordered 6-frame clip.
  const completeForward = forwardRuns.filter(
    (run) => run.frames[0] === 0 && run.frames[run.frames.length - 1] === 5 && run.frames.length >= 5,
  );
  const completeBackward = backwardRuns.filter(
    (run) => run.frames[0] === 5 && run.frames[run.frames.length - 1] === 0 && run.frames.length >= 5,
  );
  expect(completeForward.length).toBeGreaterThanOrEqual(2);
  expect(completeBackward.length).toBeGreaterThanOrEqual(2);
  // At least one full out-and-back loop in 15s and never clipped by the hero card.
  expect(m.loops).toBeGreaterThanOrEqual(1);
  expect(m.canvasInsideCard).toBe(true);
  // 2x raster: at least 184px of atlas for the 92px max display size.
  expect(recorded.canvasHeight).toBeLessThanOrEqual(92);
  expect(recorded.bitmap.h).toBeGreaterThanOrEqual(184);
});

test('explorer playback pauses off-screen and resumes on return', async ({ page }) => {
  test.setTimeout(45_000);
  await page.goto('/');
  const loop = page.getByTestId('explorer-loop');
  await loop.scrollIntoViewIfNeeded();
  await expect(loop).toHaveAttribute('data-explorer-ready', 'true');
  await page.waitForTimeout(500);
  const away = await page.evaluate(async () => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => setTimeout(r, 450));
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="explorer-loop"]')!;
    const rect = canvas.getBoundingClientRect();
    const before = { phase: canvas.dataset.explorerPhase, s: Number(canvas.dataset.explorerS), loops: canvas.dataset.explorerLoops };
    await new Promise((r) => setTimeout(r, 900));
    const after = { phase: canvas.dataset.explorerPhase, s: Number(canvas.dataset.explorerS), loops: canvas.dataset.explorerLoops };
    return { visible: rect.bottom > 0 && rect.top < window.innerHeight, before, after };
  });
  expect(away.visible).toBe(false);
  expect(away.after.s).toBe(away.before.s);
  expect(away.after.phase).toBe(away.before.phase);

  await loop.scrollIntoViewIfNeeded();
  const resumed = await page.evaluate(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="explorer-loop"]')!;
    const s0 = Number(canvas.dataset.explorerS);
    await new Promise((r) => setTimeout(r, 500));
    return { s0, s1: Number(canvas.dataset.explorerS) };
  });
  expect(Math.abs(resumed.s1 - resumed.s0)).toBeGreaterThan(5);
});

test('explorer canvas keeps its exact box through atlas decode and playback (no layout shift)', async ({ page }) => {
  test.setTimeout(45_000);
  const measure = (el: Element) => {
    const c = el as HTMLCanvasElement;
    const r = c.getBoundingClientRect();
    return {
      offsetWidth: c.offsetWidth,
      offsetHeight: c.offsetHeight,
      offsetLeft: c.offsetLeft,
      offsetTop: c.offsetTop,
      rectWidth: Math.round(r.width * 100) / 100,
      rectHeight: Math.round(r.height * 100) / 100,
      bitmapWidth: c.width,
      bitmapHeight: c.height,
    };
  };
  for (const path of ['/', '/login']) {
    // The login poster panel (and its explorer) is desktop-only.
    if (path === '/login' && (page.viewportSize()?.width ?? 0) < 1024) continue;
    await page.goto(path);
    const loop = page.getByTestId('explorer-loop');
    if (path === '/') await loop.scrollIntoViewIfNeeded();
    await expect(loop).toHaveAttribute('data-explorer-ready', 'true');
    const first = await loop.evaluate(measure);
    await page.waitForTimeout(1200);
    const later = await loop.evaluate(measure);
    expect(later, `${path} explorer box changed after first paint`).toEqual(first);
    // 16:9-ish logical canvas (482x206) and at most the 92px max display height.
    expect(first.offsetHeight).toBeLessThanOrEqual(92);
    expect(Math.abs(first.offsetWidth / first.offsetHeight - 482 / 206)).toBeLessThan(0.02);
    expect(first.bitmapWidth).toBe(482);
    expect(first.bitmapHeight).toBe(206);
  }
});

test('prefers-reduced-motion shows the static explorer poster instead of animating', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const still = page.locator('img.panda--explorer');
  await expect(still.first()).toBeVisible();
  await expect(still.first()).toHaveAttribute('src', /poster\.webp$/);
  await expect(page.locator('canvas.explorer-canvas')).toHaveCount(0);
  // Poster keeps the logical 482x206 aspect so nothing shifts when motion is allowed.
  const box = await still.first().boundingBox();
  expect(box).not.toBeNull();
  if (box) expect(box.width / box.height).toBeGreaterThan(2.2);
});

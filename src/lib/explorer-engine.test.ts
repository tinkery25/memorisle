import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EXPLORER_FPS,
  EXPLORER_GAIT,
  FRAMES_PER_CYCLE,
  TURN_FRAMES,
  createLoopTiming,
  explorerDistanceToFrame,
  explorerJourneyDistanceCss,
  hasExplorerTravel,
  loopClockForS,
  loopSnapshot,
} from './explorer-engine.ts';

test('frame index is floor(distance / stride * frames) % frames', () => {
  for (const segment of ['right', 'left'] as const) {
    const stride = EXPLORER_GAIT.stride[segment];
    const frames = FRAMES_PER_CYCLE[segment];
    for (const multiplier of [0, 0.25, 1, 1.5, 2.999, 3, 4.01, 7.75]) {
      const distance = stride * multiplier;
      const expected = ((Math.floor(multiplier * frames) % frames) + frames) % frames;
      assert.equal(explorerDistanceToFrame(segment, distance), expected, `${segment} @ ${multiplier}`);
    }
  }
});

test('zero travel distance falls back to the idle explorer pose guard', () => {
  // Loop rig: undefined keeps the default 360 logical-px path.
  assert.equal(hasExplorerTravel(undefined), true);
  assert.equal(hasExplorerTravel(124), true);
  for (const empty of [0, -0.01, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.equal(hasExplorerTravel(empty), false, `${String(empty)} should mount idle`);
  }
  // Journey rig: zero or non-finite dx/dy distance has no travel.
  assert.equal(explorerJourneyDistanceCss(0, 0), 0);
  assert.equal(explorerJourneyDistanceCss(3), 3);
  assert.equal(hasExplorerTravel(explorerJourneyDistanceCss(0, 0)), false);
  assert.equal(explorerJourneyDistanceCss(3, 4), 5);
  assert.equal(hasExplorerTravel(explorerJourneyDistanceCss(3, 4)), true);
  assert.equal(explorerJourneyDistanceCss(Number.NaN, 4), 0);
  assert.equal(hasExplorerTravel(explorerJourneyDistanceCss(Number.NaN, 4)), false);
});

test('a stride advances exactly framesPerCycle frames at 10 fps cadence', () => {
  for (const segment of ['right', 'left'] as const) {
    const stride = EXPLORER_GAIT.stride[segment];
    const frames = FRAMES_PER_CYCLE[segment];
    const cycleSeconds = frames / EXPLORER_FPS;
    const speed = stride / cycleSeconds;
    assert.ok(Math.abs(speed - EXPLORER_GAIT.speed) < 1e-6, `${segment} cycle speed matches cruise speed`);
    // 0.1 s at cruise speed = one frame step
    assert.ok(Math.abs((EXPLORER_GAIT.speed / EXPLORER_FPS) - EXPLORER_GAIT.perFrame) < 1e-9);
    for (let k = 0; k < frames; k += 1) {
      assert.equal(explorerDistanceToFrame(segment, k * EXPLORER_GAIT.perFrame + 0.01), k % frames);
    }
  }
});

test('loop schedule fits the requested turnCycle and spans the whole route', () => {
  const timing = createLoopTiming(360, { turnCycle: 4.8 });
  assert.ok(Math.abs(timing.loopSeconds - 4.8) < 1e-6, `loopSeconds ${timing.loopSeconds}`);
  assert.ok(Math.abs(timing.L - 360) < 1e-9);
  let minS = Infinity;
  let maxS = -Infinity;
  for (let t = 0; t <= timing.loopSeconds; t += 0.002) {
    const snap = loopSnapshot(timing, t);
    minS = Math.min(minS, snap.s);
    maxS = Math.max(maxS, snap.s);
    assert.ok(snap.s >= -1e-6 && snap.s <= timing.L + 1e-6, `s in range at ${t}: ${snap.s}`);
    assert.ok(Math.abs(snap.x) <= timing.L / 2 + 1e-6, `x in range at ${t}`);
  }
  assert.ok(Math.abs(minS) < 0.05, `reaches left end (${minS})`);
  assert.ok(Math.abs(maxS - timing.L) < 0.05, `reaches right end (${maxS})`);
  // The loop closes on itself.
  const start = loopSnapshot(timing, 0);
  const end = loopSnapshot(timing, timing.loopSeconds - 1e-9);
  assert.equal(start.phase, 'accelRight');
  assert.equal(end.phase, 'turnToRight');
  assert.ok(Math.abs(end.s - 0) < 1e-3);
});

test('turn clip plays 6 drawn frames forwards then backwards, once each', () => {
  const timing = createLoopTiming(360);
  const dt = timing.tTurn / TURN_FRAMES;
  const forward: number[] = [];
  for (let k = 0; k < TURN_FRAMES; k += 1) {
    const snap = loopSnapshot(timing, timing.tDecelEnd + k * dt + dt * 0.5);
    assert.equal(snap.phase, 'turnToLeft');
    assert.equal(snap.segment, 'turn');
    assert.equal(snap.velocity, 0);
    assert.equal(snap.x, timing.L / 2);
    forward.push(snap.frame);
  }
  assert.deepEqual(forward, [0, 1, 2, 3, 4, 5]);
  const backward: number[] = [];
  for (let k = 0; k < TURN_FRAMES; k += 1) {
    const snap = loopSnapshot(timing, timing.tDecelLeftEnd + k * dt + dt * 0.5);
    assert.equal(snap.phase, 'turnToRight');
    assert.equal(snap.segment, 'turn');
    assert.equal(snap.velocity, 0);
    assert.equal(snap.x, -timing.L / 2);
    backward.push(snap.frame);
  }
  assert.deepEqual(backward, [5, 4, 3, 2, 1, 0]);
});

test('satchel is never mirrored: right clip only moves right, left clip only moves left', () => {
  const timing = createLoopTiming(360);
  const dt = 0.004;
  let prev = loopSnapshot(timing, 0);
  for (let t = dt; t <= timing.loopSeconds; t += dt) {
    const snap = loopSnapshot(timing, t);
    const dx = snap.s - prev.s;
    if (snap.segment === 'right') {
      assert.ok(dx >= -1e-9, `right clip moved left at ${t}`);
      assert.notEqual(snap.phase, 'runLeft');
    } else if (snap.segment === 'left') {
      assert.ok(dx <= 1e-9, `left clip moved right at ${t}`);
    } else {
      // The turn clip pivots in place (the boundary sample can be a hair
      // short of the endpoint because of the fixed time step).
      assert.ok(Math.abs(dx) < 0.01, `turn clip moved at ${t} by ${dx}`);
    }
    prev = snap;
  }
});

test('foot slip stays within 5% through cruise, braking and launch', () => {
  const timing = createLoopTiming(360);
  const dt = 1 / 240;
  const continuousFrame = (segment: 'right' | 'left', snap: { s: number }) => {
    const distance = segment === 'right' ? snap.s : timing.L - snap.s;
    return (distance / EXPLORER_GAIT.stride[segment]) * FRAMES_PER_CYCLE[segment];
  };
  let maxSlip = 0;
  let checked = 0;
  for (let t = 0; t < timing.loopSeconds - dt; t += dt) {
    const a = loopSnapshot(timing, t);
    const b = loopSnapshot(timing, t + dt);
    if (a.segment === 'turn' || b.segment === 'turn' || a.segment !== b.segment) continue;
    const segment = a.segment;
    const groundSpeed = Math.abs(b.s - a.s) / dt;
    const cycleRate = (continuousFrame(segment, b) - continuousFrame(segment, a)) / FRAMES_PER_CYCLE[segment] / dt;
    const slip = groundSpeed / (EXPLORER_GAIT.stride[segment] * cycleRate);
    maxSlip = Math.max(maxSlip, Math.abs(slip - 1));
    checked += 1;
  }
  assert.ok(checked > 500, `checked ${checked} samples across all moving phases`);
  assert.ok(maxSlip < 0.05, `max foot slip ${(maxSlip * 100).toFixed(4)}%`);

  // Discrete sanity check at the 10 fps frame cadence: one rightward cruise
  // cycle shows each drawn frame once in order.
  const seen: number[] = [];
  for (let t = timing.tAccelEnd; t < timing.tRunEnd - 0.01; t += 0.01) {
    const snap = loopSnapshot(timing, t);
    if (seen[seen.length - 1] !== snap.frame) seen.push(snap.frame);
  }
  // Launch ends 32px into the stride, so the first cruise frame is 1; the
  // sequence steps through every drawn frame in order and wraps to 0.
  assert.deepEqual(seen.slice(0, 8), [1, 2, 3, 4, 5, 6, 7, 0]);
});

test('no running pose is held frozen: holds stay under 0.3s and braking ends in the turn clip', () => {
  const timing = createLoopTiming(360);
  const dt = 0.004;
  let lastKey = '';
  let lastChange = 0;
  let maxRunHold = 0;
  let sawDecelEnd = false;
  for (let t = 0; t <= timing.loopSeconds; t += dt) {
    const snap = loopSnapshot(timing, t);
    const key = `${snap.segment}:${snap.frame}`;
    if (key !== lastKey) {
      if (lastKey.startsWith('right:') || lastKey.startsWith('left:')) {
        maxRunHold = Math.max(maxRunHold, t - lastChange);
      }
      lastKey = key;
      lastChange = t;
    }
    if (Math.abs(t - (timing.tDecelEnd + dt * 1.5)) < dt) {
      assert.equal(snap.phase, 'turnToLeft');
      assert.equal(snap.segment, 'turn');
      sawDecelEnd = true;
    }
  }
  assert.ok(sawDecelEnd, 'deceleration hands over straight to the turn clip');
  assert.ok(maxRunHold < 0.3, `longest running-pose hold ${maxRunHold.toFixed(3)}s`);
});

test('loop clock can be seeded from a path coordinate', () => {
  const timing = createLoopTiming(360);
  for (const s of [0, 10, timing.dBrake, 180, 360 - timing.dBrake, 359]) {
    const clock = loopClockForS(timing, s);
    const snap = loopSnapshot(timing, clock);
    assert.ok(Math.abs(snap.s - s) < 0.05, `s=${s} -> ${snap.s}`);
  }
});

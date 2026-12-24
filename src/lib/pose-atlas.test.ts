import assert from 'node:assert/strict';
import test from 'node:test';
import { POSE_ATLASES, getPoseAtlas } from './pose-atlas.ts';
import { SharedPoseTicker, poseFrameAt, type FrameScheduler } from './pose-runtime.ts';

test('loop frame math wraps the full sequence and stays forward', () => {
  const sample = (ms: number) => poseFrameAt(ms, 30, 100, 'loop');
  assert.deepEqual(sample(0), { index: 0, done: false });
  assert.deepEqual(sample(999), { index: 9, done: false });
  assert.deepEqual(sample(1000), { index: 10, done: false });
  assert.deepEqual(sample(2999), { index: 29, done: false });
  assert.deepEqual(sample(3000), { index: 0, done: false });
  assert.deepEqual(sample(-50), { index: 0, done: false });
});

test('ping-pong loop plays 0..N-1 then N-2..1 without repeating endpoints', () => {
  // Idle ping-pong over frames 0-15: 0..15,14..1,0.. period 30.
  const indices = Array.from({ length: 34 }, (_, step) => poseFrameAt(step * 100, 16, 100, 'loop', { pingPong: true }).index);
  assert.deepEqual(indices.slice(0, 16), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  assert.deepEqual(indices.slice(16, 32), [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 1]);
  assert.equal(indices[32], 2);
  assert.equal(poseFrameAt(100, 1, 100, 'loop', { pingPong: true }).index, 0);
});

test('once clamps on the last frame and marks done after its full duration', () => {
  assert.deepEqual(poseFrameAt(0, 30, 100, 'once'), { index: 0, done: false });
  assert.deepEqual(poseFrameAt(2999, 30, 100, 'once'), { index: 29, done: false });
  assert.deepEqual(poseFrameAt(3000, 30, 100, 'once'), { index: 29, done: true });
  assert.deepEqual(poseFrameAt(99999, 30, 100, 'once'), { index: 29, done: true });
  assert.deepEqual(poseFrameAt(100, 1, 100, 'once'), { index: 0, done: true });
});

test('once-then-loop plays forward once, reports done, then loops', () => {
  const sample = (ms: number) => poseFrameAt(ms, 4, 100, 'once-then-loop');
  assert.deepEqual(sample(0), { index: 0, done: false });
  assert.deepEqual(sample(350), { index: 3, done: false });
  assert.deepEqual(sample(400), { index: 0, done: true });
  assert.deepEqual(sample(600), { index: 2, done: true });
  assert.deepEqual(sample(900), { index: 1, done: true });

  const ping = (ms: number) => poseFrameAt(ms, 4, 100, 'once-then-loop', { pingPong: true });
  assert.deepEqual(ping(350), { index: 3, done: false });
  assert.deepEqual(ping(400), { index: 0, done: true });
  assert.deepEqual(ping(600), { index: 2, done: true });
  assert.deepEqual(ping(800), { index: 2, done: true });
  assert.deepEqual(ping(1000), { index: 0, done: true });
});

function fakeScheduler() {
  let nextId = 1;
  const pending = new Map<number, (time: number) => void>();
  const scheduler: FrameScheduler = {
    request(callback) {
      const id = nextId++;
      pending.set(id, callback);
      return id;
    },
    cancel(id) {
      pending.delete(id);
    },
  };
  return {
    scheduler,
    get pendingCount() {
      return pending.size;
    },
    fire(time: number) {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(time);
    },
  };
}

test('shared ticker serves every subscriber from one rAF, clamps dt and stops when empty', () => {
  const fake = fakeScheduler();
  const ticker = new SharedPoseTicker(fake.scheduler);
  const a: Array<[number, number]> = [];
  const b: Array<[number, number]> = [];
  const unsubA = ticker.subscribe((now, dt) => a.push([now, dt]));
  const unsubB = ticker.subscribe((now, dt) => b.push([now, dt]));

  assert.equal(ticker.running, true);
  assert.equal(ticker.size, 2);
  assert.equal(fake.pendingCount, 1, 'two sprites share one scheduled frame');

  fake.fire(100);
  assert.deepEqual(a, [[100, 0]]);
  assert.deepEqual(b, [[100, 0]]);
  assert.equal(fake.pendingCount, 1);

  fake.fire(130);
  assert.deepEqual(a.at(-1), [130, 30]);
  assert.deepEqual(b.at(-1), [130, 30]);

  fake.fire(500);
  assert.deepEqual(a.at(-1), [500, 50], 'dt is capped at 50ms');

  unsubA();
  assert.equal(ticker.size, 1);
  assert.equal(fake.pendingCount, 1);
  fake.fire(540);
  assert.equal(a.length, 3);
  assert.equal(b.length, 4);

  unsubB();
  assert.equal(ticker.size, 0);
  assert.equal(ticker.running, false);
  assert.equal(fake.pendingCount, 0);
});

test('shared ticker pauses and resumes without a catch-up jump', () => {
  const fake = fakeScheduler();
  const ticker = new SharedPoseTicker(fake.scheduler);
  const ticks: Array<[number, number]> = [];
  ticker.subscribe((now, dt) => ticks.push([now, dt]));

  fake.fire(100);
  fake.fire(140);
  assert.deepEqual(ticks, [[100, 0], [140, 40]]);

  ticker.setPaused(true);
  assert.equal(ticker.isPaused, true);
  assert.equal(ticker.running, false);
  assert.equal(fake.pendingCount, 0);
  fake.fire(1000); // nothing scheduled; paused ticks cannot run
  assert.equal(ticks.length, 2);

  ticker.setPaused(false);
  assert.equal(ticker.running, true);
  assert.equal(fake.pendingCount, 1);
  fake.fire(5000);
  assert.deepEqual(ticks.at(-1), [5000, 0], 'resume starts a fresh dt window');
  fake.fire(5030);
  assert.deepEqual(ticks.at(-1), [5030, 30]);
});

test('batch-1 pose metadata keeps the authored modes, frames and shared anchor geometry valid', () => {
  assert.ok(POSE_ATLASES.idle);
  assert.equal(POSE_ATLASES.idle.mode, 'loop');
  assert.equal(POSE_ATLASES.idle.pingPong, false);
  assert.equal(POSE_ATLASES.celebration.mode, 'once');
  assert.equal(POSE_ATLASES.encourage.mode, 'once');
  assert.equal(POSE_ATLASES.encourage.glow, 'warm');
  assert.equal(getPoseAtlas('study'), undefined, 'the other poses stay on Lottie');

  for (const atlas of Object.values(POSE_ATLASES)) {
    assert.equal(atlas.frames.length, 30);
    assert.equal(atlas.frameMs, 100);
    assert.ok(atlas.anchor.x > 0 && atlas.anchor.x < atlas.canvas.w);
    assert.ok(atlas.anchor.y > 0 && atlas.anchor.y <= atlas.canvas.h);
    for (const frame of atlas.frames) {
      assert.ok(frame.x >= 0 && frame.y >= 0 && frame.w > 0 && frame.h > 0);
      assert.ok(atlas.anchor.x + frame.ox >= 0);
      assert.ok(atlas.anchor.y + frame.oy >= 0);
      assert.ok(atlas.anchor.x + frame.ox + frame.w <= atlas.canvas.w);
      assert.ok(atlas.anchor.y + frame.oy + frame.h <= atlas.canvas.h);
    }
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { SPRINGS, clamp01, cubicBezier, easeOutBack, lerp } from './motion.ts';

test('motion.ts exposes the three shared spring presets', () => {
  for (const key of ['snappy', 'bouncy', 'gentle'] as const) {
    const preset = SPRINGS[key];
    assert.equal(preset.type, 'spring');
    assert.ok(preset.stiffness > 0 && preset.damping > 0 && preset.mass > 0);
  }
  // Bouncier preset has proportionally less damping than the gentle settle.
  assert.ok(SPRINGS.bouncy.damping < SPRINGS.gentle.damping);
  assert.ok(SPRINGS.snappy.stiffness > SPRINGS.gentle.stiffness);
});

test('cubicBezier clamps and interpolates endpoints', () => {
  const exit = cubicBezier(0.76, 0, 0.24, 1);
  assert.equal(exit(-1), 0);
  assert.equal(exit(0), 0);
  assert.equal(exit(1), 1);
  assert.equal(exit(2), 1);
  let previous = -1;
  for (let i = 0; i <= 20; i += 1) {
    const value = exit(i / 20);
    assert.ok(value >= previous - 1e-9, 'monotonic');
    previous = value;
  }
  const linear = cubicBezier(0, 0, 1, 1);
  assert.ok(Math.abs(linear(0.25) - 0.25) < 1e-3);
});

test('easeOutBack overshoots then settles at 1; helpers clamp', () => {
  assert.ok(Math.abs(easeOutBack(0)) < 1e-9);
  assert.ok(Math.abs(easeOutBack(1) - 1) < 1e-9);
  assert.ok(easeOutBack(0.7) > 1, 'overshoots near the end');
  assert.equal(clamp01(-0.2), 0);
  assert.equal(clamp01(1.2), 1);
  assert.equal(lerp(10, 20, 0.25), 12.5);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FEEDBACK_TONE_MAX_MS,
  HAPTIC_CORRECT_MS,
  HAPTIC_WRONG_PATTERN,
  QUIZ_CHECK_MIN_MS,
  QUIZ_SOUND_MUTED_KEY,
  checkErrorMessage,
  countUpValue,
  feedbackReactionPose,
  feedbackSoundDurationMs,
  feedbackToneSchedule,
  hapticPattern,
  isPermanentQuizError,
  readSoundMuted,
  resultReactionPose,
  triggerHaptic,
  withSingleRetry,
  writeSoundMuted,
} from './quiz-feedback.ts';

test('the optimistic Checking beat stays under 400 ms', () => {
  assert.ok(QUIZ_CHECK_MIN_MS > 0);
  assert.ok(QUIZ_CHECK_MIN_MS < 400);
});

test('withSingleRetry retries once after a transient failure and succeeds', async () => {
  let calls = 0;
  const waits: number[] = [];
  const result = await withSingleRetry(
    async () => {
      calls += 1;
      if (calls === 1) throw new Error('Failed to fetch');
      return 'ok';
    },
    { delayMs: 25, waitFor: async (ms) => { waits.push(ms); } },
  );
  assert.equal(result, 'ok');
  assert.equal(calls, 2);
  assert.deepEqual(waits, [25]);
});

test('withSingleRetry surfaces the error after the retry also fails', async () => {
  let calls = 0;
  await assert.rejects(
    withSingleRetry(
      async () => {
        calls += 1;
        throw new Error('network down');
      },
      { waitFor: async () => {} },
    ),
    /network down/,
  );
  assert.equal(calls, 2);
});

test('withSingleRetry does not retry permanent quiz errors', async () => {
  let calls = 0;
  await assert.rejects(
    withSingleRetry(
      async () => {
        calls += 1;
        throw new Error('Quiz was not found');
      },
      { waitFor: async () => {} },
    ),
    /Quiz was not found/,
  );
  assert.equal(calls, 1);
  assert.equal(isPermanentQuizError(new Error('Quiz was not found')), true);
  assert.equal(isPermanentQuizError(new Error('Failed to fetch')), false);
});

test('checkErrorMessage keeps permanent errors specific and network errors clear', () => {
  assert.match(checkErrorMessage(new Error('Quiz was not found')), /expired/i);
  assert.match(checkErrorMessage(new Error('Authentication is required')), /session/i);
  assert.match(checkErrorMessage(new Error('Failed to fetch')), /could not check that answer/i);
});

test('haptics: short pulse for right, double pulse for wrong, and failures are ignored', () => {
  assert.equal(hapticPattern(true), HAPTIC_CORRECT_MS);
  assert.deepEqual(hapticPattern(false), [...HAPTIC_WRONG_PATTERN]);
  assert.equal(HAPTIC_WRONG_PATTERN.length, 3, 'pulse, pause, pulse');
  assert.ok(HAPTIC_CORRECT_MS < HAPTIC_WRONG_PATTERN[0] + HAPTIC_WRONG_PATTERN[1] + HAPTIC_WRONG_PATTERN[2]);

  const calls: Array<number | number[]> = [];
  const supported = { vibrate: (pattern: VibratePattern) => { calls.push(pattern); return true; } };
  assert.equal(triggerHaptic(true, supported), true);
  assert.equal(triggerHaptic(false, supported), true);
  assert.deepEqual(calls, [HAPTIC_CORRECT_MS, [...HAPTIC_WRONG_PATTERN]]);
  assert.equal(triggerHaptic(true, {}), false);
  assert.equal(triggerHaptic(false, { vibrate: () => { throw new Error('blocked'); } }), false);
});

test('feedback tones are synthesised blips of 150 ms or less', () => {
  for (const kind of ['correct', 'wrong'] as const) {
    const tones = feedbackToneSchedule(kind);
    assert.ok(tones.length > 0);
    for (const tone of tones) {
      assert.ok(tone.durationMs > 0 && tone.durationMs <= FEEDBACK_TONE_MAX_MS);
      assert.ok(tone.frequency > 0);
    }
    const total = feedbackSoundDurationMs(kind);
    assert.ok(total <= FEEDBACK_TONE_MAX_MS, `${kind} ends at ${total} ms`);
  }
  assert.ok(feedbackSoundDurationMs('correct') >= 100);
  assert.ok(feedbackSoundDurationMs('wrong') >= 100);
});

test('mute preference round-trips and tolerates blocked storage', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  assert.equal(readSoundMuted(storage), false);
  writeSoundMuted(true, storage);
  assert.equal(values.get(QUIZ_SOUND_MUTED_KEY), '1');
  assert.equal(readSoundMuted(storage), true);
  writeSoundMuted(false, storage);
  assert.equal(readSoundMuted(storage), false);

  const blockedRead = { getItem: () => { throw new Error('blocked'); } };
  const blockedWrite = { setItem: () => { throw new Error('blocked'); } };
  assert.equal(readSoundMuted(blockedRead), false);
  assert.doesNotThrow(() => writeSoundMuted(true, blockedWrite));
});

test('Pippin poses map feedback and final score to existing poses', () => {
  assert.equal(feedbackReactionPose('idle'), 'lightbulb');
  assert.equal(feedbackReactionPose('checking'), 'lightbulb');
  assert.equal(feedbackReactionPose('correct'), 'celebration');
  assert.equal(feedbackReactionPose('wrong'), 'encourage');
  assert.equal(resultReactionPose(90), 'celebration');
  assert.equal(resultReactionPose(60), 'encourage');
  assert.equal(resultReactionPose(30), 'tired');
});

test('XP count-up eases monotonically from 0 to the target', () => {
  assert.equal(countUpValue(90, 0), 0);
  assert.equal(countUpValue(90, 1), 90);
  assert.equal(countUpValue(90, 2), 90);
  let previous = -1;
  for (let step = 0; step <= 10; step += 1) {
    const value = countUpValue(90, step / 10);
    assert.ok(value >= previous);
    previous = value;
  }
  assert.ok(countUpValue(90, 0.5) > 45, 'ease-out reaches most of the value early');
});

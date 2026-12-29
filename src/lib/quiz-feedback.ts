/**
 * Pure helpers behind the quiz's instant-feedback loop: retry policy, haptic
 * patterns, the tiny Web Audio blip schedules, mute preference and the Pippin
 * reaction poses. Kept free of React so Node unit tests can cover them.
 */

/** How long the optimistic "Checking" state stays visible at minimum. */
export const QUIZ_CHECK_MIN_MS = 280;
/** Delay before the single automatic retry when an answer check fails. */
export const QUIZ_CHECK_RETRY_DELAY_MS = 300;
export const QUIZ_SOUND_MUTED_KEY = 'memorisle:quiz-sound-muted';
export const FEEDBACK_TONE_MAX_MS = 150;

export type FeedbackSound = 'correct' | 'wrong';
export type QuizReactionPose = 'idle' | 'lightbulb' | 'celebration' | 'reassure' | 'tired';
export type CheckStatus = 'idle' | 'checking' | 'correct' | 'wrong';

export type ToneStep = {
  frequency: number;
  startMs: number;
  durationMs: number;
  type: OscillatorType;
  gain: number;
};

export const wait = (ms: number) => new Promise<void>((resolve) => {
  setTimeout(resolve, ms);
});

/** Errors that will not change on a retry (expired quiz, auth, malformed data). */
export function isPermanentQuizError(cause: unknown): boolean {
  const message = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : '';
  return /quiz was not found|authentication is required|study zone was not found|stored quiz|malformed/i.test(message);
}

/**
 * Runs `operation`, retrying once after `delayMs` when it fails with an error
 * that may be transient. A second failure is thrown unchanged. Permanent
 * errors (missing quiz, auth) skip the retry.
 */
export async function withSingleRetry<T>(
  operation: () => Promise<T>,
  options: {
    delayMs?: number;
    waitFor?: (ms: number) => Promise<void>;
    shouldRetry?: (error: unknown) => boolean;
  } = {},
): Promise<T> {
  const {
    delayMs = QUIZ_CHECK_RETRY_DELAY_MS,
    waitFor = wait,
    shouldRetry = (error) => !isPermanentQuizError(error),
  } = options;
  try {
    return await operation();
  } catch (firstError) {
    if (!shouldRetry(firstError)) throw firstError;
    await waitFor(delayMs);
    return operation();
  }
}

export function checkErrorMessage(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : '';
  if (/quiz was not found/i.test(message)) {
    return 'That quiz session has expired. Refresh the page to load a fresh set of questions.';
  }
  if (/authentication is required/i.test(message)) {
    return 'Your session has ended. Sign in again to keep going.';
  }
  return 'We could not check that answer. Check your connection and try again.';
}

// ---------------------------------------------------------------------------
// Haptics: one short pulse for right, a double pulse for wrong.
// ---------------------------------------------------------------------------

export const HAPTIC_CORRECT_MS = 32;
export const HAPTIC_WRONG_PATTERN = [36, 56, 36] as const;

export function hapticPattern(isCorrect: boolean): number | number[] {
  return isCorrect ? HAPTIC_CORRECT_MS : [...HAPTIC_WRONG_PATTERN];
}

export function triggerHaptic(
  isCorrect: boolean,
  target: { vibrate?: (pattern: VibratePattern) => boolean } | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined,
): boolean {
  if (!target || typeof target.vibrate !== 'function') return false;
  try {
    return Boolean(target.vibrate(hapticPattern(isCorrect)));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Synthesised Web Audio blips: every note ends within 150 ms.
// ---------------------------------------------------------------------------

const TONE_SCHEDULES: Record<FeedbackSound, ToneStep[]> = {
  correct: [
    { frequency: 659.25, startMs: 0, durationMs: 70, type: 'sine', gain: 0.06 },
    { frequency: 987.77, startMs: 65, durationMs: 80, type: 'sine', gain: 0.07 },
  ],
  wrong: [
    { frequency: 246.94, startMs: 0, durationMs: 75, type: 'triangle', gain: 0.055 },
    { frequency: 185, startMs: 68, durationMs: 78, type: 'triangle', gain: 0.05 },
  ],
};

export function feedbackToneSchedule(kind: FeedbackSound): ToneStep[] {
  return TONE_SCHEDULES[kind].map((tone) => ({ ...tone }));
}

export function feedbackSoundDurationMs(kind: FeedbackSound): number {
  return Math.max(...TONE_SCHEDULES[kind].map((tone) => tone.startMs + tone.durationMs));
}

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    audioContext ??= new Ctor();
    return audioContext;
  } catch {
    return null;
  }
}

/** Create the AudioContext inside the Check click so iOS can play later. */
export function primeFeedbackAudio(): void {
  const context = getAudioContext();
  if (context && context.state === 'suspended') {
    void context.resume().catch(() => undefined);
  }
}

/** Warm the AudioContext during idle after the quiz mounts, so the first Check does not pay init cost. */
export function warmFeedbackAudio(): void {
  const context = getAudioContext();
  if (context && context.state === 'suspended') {
    // Initialises the audio backend as far as autoplay policy allows; the
    // Check click only has to resume an already-warm context.
    void context.resume().catch(() => undefined);
  }
}

export function playFeedbackSound(kind: FeedbackSound, muted: boolean): void {
  if (muted) return;
  const context = getAudioContext();
  if (!context) return;
  try {
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    const base = context.currentTime + 0.005;
    for (const tone of TONE_SCHEDULES[kind]) {
      const startAt = base + tone.startMs / 1000;
      const endAt = base + (tone.startMs + tone.durationMs) / 1000;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = tone.type;
      oscillator.frequency.setValueAtTime(tone.frequency, startAt);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(tone.gain, startAt + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, endAt);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(startAt);
      oscillator.stop(endAt + 0.005);
    }
  } catch {
    // Sound is optional: never let an audio failure interrupt the quiz.
  }
}

type ReadableStorage = { getItem(key: string): string | null };
type WritableStorage = { setItem(key: string, value: string): void };

function localStorageOrUndefined(): Storage | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

export function readSoundMuted(storage: ReadableStorage | undefined = localStorageOrUndefined()): boolean {
  try {
    return storage?.getItem(QUIZ_SOUND_MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeSoundMuted(muted: boolean, storage: WritableStorage | undefined = localStorageOrUndefined()): void {
  try {
    storage?.setItem(QUIZ_SOUND_MUTED_KEY, muted ? '1' : '0');
  } catch {
    // Private mode / quota: the toggle still works for this tab.
  }
}

// ---------------------------------------------------------------------------
// Pippin reactions and the end-of-quiz count-up.
// ---------------------------------------------------------------------------

export function feedbackReactionPose(status: CheckStatus): QuizReactionPose {
  if (status === 'correct') return 'celebration';
  if (status === 'wrong') return 'reassure';
  // Checking is the thinking beat: lightbulb plays as a once reaction while
  // the answer is checked; idle is the resting pose.
  if (status === 'checking') return 'lightbulb';
  return 'idle';
}

export function resultReactionPose(percentage: number): QuizReactionPose {
  if (percentage >= 80) return 'celebration';
  if (percentage >= 50) return 'reassure';
  return 'tired';
}

/** Eased XP counter value for progress in [0, 1]. */
export function countUpValue(target: number, progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  const eased = 1 - (1 - clamped) ** 3;
  return Math.round(target * eased);
}

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { POSE_ATLASES, POSE_ROLES, getPoseAtlas, getPoseRole } from './pose-atlas.ts';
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

test('loop cross-fade overlaps tail into head across N-K steps and keeps every frame', () => {
  const sample = (ms: number, options = {}) => poseFrameAt(ms, 30, 100, 'loop', { crossFadeFrames: 3, ...options });
  assert.deepEqual(sample(0), { index: 0, done: false, fromIndex: 27, mix: 1 / 3 });
  assert.deepEqual(sample(100), { index: 1, done: false, fromIndex: 28, mix: 2 / 3 });
  assert.deepEqual(sample(200), { index: 2, done: false });
  assert.deepEqual(sample(300), { index: 3, done: false });
  assert.deepEqual(sample(2600), { index: 26, done: false });
  // Effective period is N-K = 27 frames; the wrap dissolves F27 into F0.
  assert.deepEqual(sample(2700), { index: 0, done: false, fromIndex: 27, mix: 1 / 3 });
  assert.deepEqual(sample(2799), { index: 0, done: false, fromIndex: 27, mix: 1 / 3 });
  assert.deepEqual(sample(2800), { index: 1, done: false, fromIndex: 28, mix: 2 / 3 });
  // Ping-pong poses ignore cross-fade and step forward/reverse as before.
  const ping = poseFrameAt(0, 30, 100, 'loop', { crossFadeFrames: 3, pingPong: true });
  assert.equal(ping.fromIndex, undefined);
  assert.equal(ping.index, 0);
  const pingEnd = poseFrameAt(2900, 30, 100, 'loop', { crossFadeFrames: 3, pingPong: true });
  assert.equal(pingEnd.fromIndex, undefined);
  assert.equal(pingEnd.index, 29);
  // Cross-fade only applies to loop mode; once/once-then-loop never blend.
  assert.equal(poseFrameAt(0, 30, 100, 'once', { crossFadeFrames: 3 }).fromIndex, undefined);
  assert.equal(poseFrameAt(0, 30, 100, 'once-then-loop', { crossFadeFrames: 3 }).fromIndex, undefined);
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

test('pose metadata keeps authored modes, roles, frames, cross-fades and shared anchor geometry valid', () => {
  assert.deepEqual(Object.keys(POSE_ATLASES).sort(), [
    'celebration',
    'idle',
    'lightbulb',
    'reassure',
    'streak',
    'study',
    'tired',
    'welcome',
  ]);
  assert.equal(POSE_ATLASES.idle.mode, 'loop');
  assert.equal(POSE_ATLASES.idle.role, 'ambient');
  assert.equal(POSE_ATLASES.idle.pingPong, false);
  assert.equal(POSE_ATLASES.idle.crossFadeFrames, 0);
  assert.equal(POSE_ATLASES.celebration.mode, 'once');
  assert.equal(POSE_ATLASES.celebration.role, 'reaction');
  assert.equal(POSE_ATLASES.reassure.mode, 'once');
  assert.equal(POSE_ATLASES.reassure.role, 'reaction');
  assert.equal(POSE_ATLASES.reassure.glow, 'warm');

  // Batch 2: welcome + study + tired + streak loop; lightbulb is a reaction.
  assert.equal(POSE_ATLASES.welcome.mode, 'loop');
  assert.equal(POSE_ATLASES.welcome.role, 'ambient');
  assert.equal(POSE_ATLASES.welcome.posterFrame, 14, 'welcome poster is the smiling mid-wave frame');
  assert.equal(POSE_ATLASES.welcome.crossFadeFrames, 0);
  assert.equal(POSE_ATLASES.study.mode, 'loop');
  assert.equal(POSE_ATLASES.study.role, 'ambient');
  assert.equal(POSE_ATLASES.study.crossFadeFrames, 3);
  assert.equal(POSE_ATLASES.tired.mode, 'loop');
  assert.equal(POSE_ATLASES.tired.role, 'ambient');
  assert.equal(POSE_ATLASES.tired.crossFadeFrames, 3);
  assert.equal(POSE_ATLASES.streak.mode, 'loop');
  assert.equal(POSE_ATLASES.streak.role, 'ambient');
  assert.equal(POSE_ATLASES.streak.crossFadeFrames, 2);
  assert.equal(POSE_ATLASES.streak.pingPong, false, 'streak loops forward with a seam cross-fade, never ping-pong');
  assert.equal(POSE_ATLASES.lightbulb.mode, 'once');
  assert.equal(POSE_ATLASES.lightbulb.role, 'reaction');
  assert.equal(POSE_ATLASES.lightbulb.crossFadeFrames, 0);

  assert.equal(getPoseAtlas('welcome-lottie'), undefined, 'welcome-lottie alias is retired once welcome is an atlas');
  assert.equal(getPoseAtlas('encourage'), undefined, 'encourage pose is removed');
  assert.equal(getPoseRole('encourage'), undefined, 'encourage is no longer a pose');
  assert.equal(getPoseRole('cheer'), undefined, 'cheer alias is removed');
  assert.equal(POSE_ROLES.reassure, 'reaction');
  assert.equal(POSE_ROLES.lightbulb, 'reaction');
  assert.equal(POSE_ROLES.welcome, 'ambient');
  assert.equal(POSE_ROLES.study, 'ambient');
  assert.equal(POSE_ROLES.tired, 'ambient');
  assert.equal(POSE_ROLES.streak, 'ambient');
  assert.equal(getPoseRole('welcome-lottie'), undefined, 'welcome-lottie is no longer a pose');
  assert.equal(getPoseRole('rest'), 'ambient');
  assert.equal(getPoseRole('lost'), 'ambient');
  assert.equal(getPoseRole('dance'), 'reaction');

  const root = fileURLToPath(new URL('../../', import.meta.url));
  for (const atlas of Object.values(POSE_ATLASES)) {
    assert.equal(atlas.frames.length, 30, `${atlas.pose} keeps every source frame`);
    assert.equal(atlas.frameMs, 100);
    assert.equal(atlas.role, atlas.mode === 'loop' ? 'ambient' : 'reaction');
    assert.equal(POSE_ROLES[atlas.pose as keyof typeof POSE_ROLES], atlas.role);
    assert.ok(atlas.anchor.x > 0 && atlas.anchor.x < atlas.canvas.w);
    assert.ok(atlas.anchor.y > 0 && atlas.anchor.y <= atlas.canvas.h);
    if (atlas.mode === 'loop') {
      assert.ok(atlas.crossFadeFrames >= 0 && atlas.crossFadeFrames < atlas.frames.length / 2);
    } else {
      assert.equal(atlas.crossFadeFrames, 0, `${atlas.pose} reaction has no loop cross-fade`);
    }
    assert.ok(atlas.textureScale > 0 && atlas.textureScale <= 1);
    assert.ok(atlas.canvas.h <= Math.ceil(atlas.maxDisplayHeight * 2) + 1);
    for (const frame of atlas.frames) {
      assert.ok(frame.x >= 0 && frame.y >= 0 && frame.w > 0 && frame.h > 0);
      assert.ok(atlas.anchor.x + frame.ox >= 0);
      assert.ok(atlas.anchor.y + frame.oy >= 0);
      assert.ok(atlas.anchor.x + frame.ox + frame.w <= atlas.canvas.w);
      assert.ok(atlas.anchor.y + frame.oy + frame.h <= atlas.canvas.h);
    }
    const atlasBytes = statSync(join(root, 'public', atlas.file.replace(/^\//, ''))).size;
    assert.ok(atlasBytes <= 307200, `${atlas.pose} atlas ${atlasBytes} B exceeds the 300 KB budget`);
    const posterBytes = statSync(join(root, 'public', atlas.poster.replace(/^\//, ''))).size;
    assert.ok(posterBytes > 0 && posterBytes < atlasBytes);
  }

  // All Lottie timelines are gone: every non-explorer pose is an atlas.
  for (const name of ['welcome.json', 'study.json', 'tired.json', 'streak.json', 'lightbulb.json', 'encourage.json', 'celebration.json']) {
    assert.throws(
      () => statSync(join(root, 'public', 'pippin-lottie', name)),
      `${name} should be removed with public/pippin-lottie/`,
    );
  }
  assert.throws(
    () => statSync(join(root, 'public', 'pippin-lottie')),
    'public/pippin-lottie/ should be deleted entirely',
  );
});

type CallSiteContext = 'ambient' | 'reaction' | 'mixed' | 'gallery';

const CALL_SITE_CONTEXTS: Record<string, CallSiteContext> = {
  'components/session-welcome.tsx': 'ambient',
  'components/out-of-energy-screen.tsx': 'ambient',
  'components/daily-goal-onboarding.tsx': 'ambient',
  'components/quiz-pippin.tsx': 'reaction',
  'components/zone-crossing.tsx': 'reaction',
  'components/zone-trail.tsx': 'ambient',
  'components/zone-walker.tsx': 'mixed',
  'pages/login.tsx': 'ambient',
  'pages/not-found.tsx': 'ambient',
  'preview.tsx': 'gallery',
  'public/pages/landing.tsx': 'mixed',
};

type PoseCallRecord = {
  file: string;
  line: number;
  pose: string;
  step?: string;
  role: string;
  hasOnDone: boolean;
  context: CallSiteContext;
};

const srcRoot = fileURLToPath(new URL('../', import.meta.url));

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap((entry) => {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) return listSourceFiles(path);
      return /\.(ts|tsx)$/.test(entry) && !entry.endsWith('.test.ts') ? [path] : [];
    });
}

function lineAt(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

function openingTagAt(text: string, start: number): string {
  const selfClosing = text.indexOf('/>', start);
  const closing = text.indexOf('>', start);
  const stop = selfClosing >= 0 ? selfClosing + 2 : closing + 1;
  return text.slice(start, stop < 0 ? undefined : stop);
}

function matchingBrace(text: string, openIndex: number): number {
  let depth = 0;
  for (let index = openIndex; index < text.length; index += 1) {
    if (text[index] === '{') depth += 1;
    if (text[index] === '}') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function quotedStrings(expr: string): string[] {
  return [...expr.matchAll(/['"]([a-z][a-z-]*)['"]/g)].map((match) => match[1]);
}

function parseStepPoses(text: string): Array<{ pose: string; step: string }> {
  const decl = text.match(/const STEP_POSE[^=]*=\s*\{([\s\S]*?)\};/);
  assert.ok(decl, 'daily-goal-onboarding STEP_POSE not found');
  return [...decl[1].matchAll(/(\w+):\s*'([^']+)'/g)].map((match) => ({ step: match[1], pose: match[2] }));
}

function parseQuizReactionPoses(): string[] {
  const text = readFileSync(join(srcRoot, 'lib', 'quiz-feedback.ts'), 'utf8');
  const decl = text.match(/export type QuizReactionPose = ([^;]+);/);
  assert.ok(decl, 'QuizReactionPose type not found');
  return quotedStrings(decl[1]);
}

function parsePreviewPoses(text: string): string[] {
  const decl = text.match(/\(\[([^\]]+)\]\s+as const\)/);
  assert.ok(decl, 'preview pose list not found');
  return quotedStrings(decl[1]);
}

function parsePandaPose(text: string): string[] {
  const decl = text.match(/const pandaPose = ([^;]+);/s);
  assert.ok(decl, 'landing pandaPose not found');
  return quotedStrings(decl[1]);
}

function poseValuesForCall(
  rel: string,
  snippet: string,
  wholeText: string,
): Array<{ pose: string; step?: string }> {
  const poseIndex = snippet.search(/\bpose\s*=/);
  if (poseIndex < 0) return [{ pose: 'welcome' }];
  const after = snippet.slice(poseIndex).trimStart();
  const staticMatch = after.match(/^pose\s*=\s*['"]([^'"]+)['"]/);
  if (staticMatch) return [{ pose: staticMatch[1] }];

  const braceIndex = snippet.indexOf('{', poseIndex);
  assert.ok(braceIndex >= 0, `${rel}: RedPanda pose expression has no opening brace`);
  const closeIndex = matchingBrace(snippet, braceIndex);
  assert.ok(closeIndex > braceIndex, `${rel}: RedPanda pose expression is unbalanced`);
  const expr = snippet.slice(braceIndex + 1, closeIndex).trim();

  if (rel === 'components/daily-goal-onboarding.tsx' && expr.includes('STEP_POSE')) {
    return parseStepPoses(wholeText);
  }
  if (rel === 'components/quiz-pippin.tsx' && expr === 'layer') {
    return parseQuizReactionPoses().map((pose) => ({ pose }));
  }
  if (rel === 'preview.tsx' && expr === 'pose') {
    return parsePreviewPoses(wholeText).map((pose) => ({ pose }));
  }
  if (rel === 'public/pages/landing.tsx' && expr === 'pandaPose') {
    return parsePandaPose(wholeText).map((pose) => ({ pose }));
  }
  const quoted = quotedStrings(expr);
  assert.ok(quoted.length > 0, `${rel}: unclassified dynamic RedPanda pose expression: ${expr}`);
  return quoted.map((pose) => ({ pose }));
}

test('every RedPanda call site respects pose roles (ambient screens never freeze a reaction pose)', () => {
  const records: PoseCallRecord[] = [];
  const violations: string[] = [];
  let callSites = 0;

  for (const file of listSourceFiles(srcRoot)) {
    const text = readFileSync(file, 'utf8');
    if (!/<RedPanda\b/.test(text)) continue;
    const rel = file.slice(srcRoot.length).replaceAll('\\', '/');
    const context = CALL_SITE_CONTEXTS[rel];
    assert.ok(context, `categorize the new RedPanda call site in ${rel} (ambient/reaction/mixed/gallery)`);

    for (const match of text.matchAll(/<RedPanda\b/g)) {
      callSites += 1;
      const snippet = openingTagAt(text, match.index ?? 0);
      const hasOnDone = /\bonDone\s*=/.test(snippet);
      const line = lineAt(text, match.index ?? 0);
      for (const item of poseValuesForCall(rel, snippet, text)) {
        const role = getPoseRole(item.pose);
        assert.ok(role, `${rel}:${line} uses pose '${item.pose}' with no POSE_ROLES entry`);
        records.push({ file: rel, line, pose: item.pose, step: item.step, role, hasOnDone, context });
        if (
          rel === 'components/quiz-pippin.tsx' &&
          (item.pose === 'reassure' || item.pose === 'lightbulb') &&
          !hasOnDone
        ) {
          violations.push(`${rel}:${line} plays reaction pose '${item.pose}' without onDone`);
        }
        if (context !== 'ambient' || role !== 'reaction' || hasOnDone) continue;
        // Onboarding's terminal ready step intentionally holds the final
        // celebration frame; every other ambient pose must loop.
        const isOnboardingReady =
          rel === 'components/daily-goal-onboarding.tsx' && item.step === 'ready' && item.pose === 'celebration';
        if (!isOnboardingReady) {
          violations.push(`${rel}:${line} uses reaction pose '${item.pose}' on an ambient screen without onDone`);
        }
      }
    }
  }

  const inventory = records
    .map((record) => `${record.file}:${record.line} ${record.pose} (${record.role}${record.step ? ` step=${record.step}` : ''}${record.hasOnDone ? ' onDone' : ''} [${record.context}])`)
    .join('\n');
  assert.equal(callSites, 19, `RedPanda call-site inventory changed; categorize new sites:\n${inventory}`);
  assert.deepEqual(violations, [], inventory);

  const sessionPoses = records.filter((record) => record.file === 'components/session-welcome.tsx').map((record) => record.pose);
  assert.deepEqual(
    [...new Set(sessionPoses)].sort(),
    ['streak', 'welcome'],
    `session welcome must resolve only to streak or welcome:\n${inventory}`,
  );

  const onboarding = records.filter((record) => record.file === 'components/daily-goal-onboarding.tsx');
  const onboardingPose = (step: string) => onboarding.find((record) => record.step === step)?.pose;
  assert.equal(onboardingPose('intro'), 'welcome');
  assert.equal(onboardingPose('name'), 'welcome');
  assert.equal(onboardingPose('goal'), 'study');
  assert.equal(onboardingPose('reminder'), 'streak', 'onboarding reminder uses the streak atlas');
  assert.equal(onboarding.find((record) => record.step === 'reminder')?.role, 'ambient');
  assert.equal(onboardingPose('ready'), 'celebration');
  assert.equal(onboarding.find((record) => record.step === 'goal')?.role, 'ambient');

  const redPandaSource = readFileSync(join(srcRoot, 'components', 'red-panda.tsx'), 'utf8');
  assert.doesNotMatch(redPandaSource, /welcome-lottie/, 'welcome-lottie alias is retired after batch 2');
  const pandaPoseDecl = redPandaSource.match(/export type PandaPose =([\s\S]*?);/);
  assert.ok(pandaPoseDecl, 'PandaPose type not found');
  const pandaPoses = quotedStrings(pandaPoseDecl[1]);
  const usedPoses = new Set(records.map((record) => record.pose));
  for (const pose of pandaPoses) {
    assert.ok(usedPoses.has(pose), `call-site inventory must cover PandaPose '${pose}':\n${inventory}`);
  }
  assert.equal(pandaPoses.length, 9, 'all nine Pippin poses stay covered');

  // Every pose backed by an atlas has the mode its role promises: ambient
  // poses loop forever; reactions play once and hold/callback via onDone.
  for (const pose of usedPoses) {
    const atlas = getPoseAtlas(pose);
    const role = getPoseRole(pose);
    if (!atlas) continue;
    assert.equal(atlas.role, role, `${pose} atlas role matches POSE_ROLES`);
    assert.equal(atlas.mode, role === 'ambient' ? 'loop' : 'once', `${pose} mode matches role`);
  }

  const quizPippinSource = readFileSync(join(srcRoot, 'components', 'quiz-pippin.tsx'), 'utf8');
  const preloadDecl = quizPippinSource.match(/const ATLAS_POSES[^=]*=\s*\[([^\]]+)\]/);
  assert.ok(preloadDecl, 'QuizPippin ATLAS_POSES list not found');
  const preloaded = quotedStrings(preloadDecl[1]);
  for (const pose of parseQuizReactionPoses()) {
    assert.ok(preloaded.includes(pose), `QuizPippin preloads quiz pose '${pose}'`);
  }
  assert.match(quizPippinSource, /layer === 'reassure' \|\| layer === 'lightbulb'/, 'QuizPippin wires onDone for reassure and lightbulb');
  assert.match(quizPippinSource, /finishedPose !== 'reassure' && finishedPose !== 'lightbulb'/, 'QuizPippin returns reassure/lightbulb reactions to idle rest');
});

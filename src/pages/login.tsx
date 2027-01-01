import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, ArrowRight, Compass, KeyRound, LockKeyhole, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrandMark } from '@/components/brand';
import { CaptchaWidget, captchaEnabled } from '@/components/captcha-widget';
import { ForgeActionButton, useForgePhase, type ForgePhase } from '@/components/forge-action-button';
import { IslandScene } from '@/components/island-art';
import { ExplorerTurn, RedPanda } from '@/components/red-panda';
import { ExplorerCanvas, type ExplorerCanvasHandle } from '@/components/explorer';
import { EXPLORER_CANVAS, EXPLORER_GAIT, explorerDistanceToFrame } from '@/lib/explorer-engine';
import { SPRINGS, clamp01, cubicBezier, easeOutBack, lerp } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { applyAppMeta } from '@/public/meta';
import { APP_SHELL_META } from '@/public/site';
import { useAuth } from '@/lib/auth';
import { beginGoogleSignIn, exchangeGoogleCode, googleNonce, readGoogleCallback } from '@/lib/google-oauth';

type Step = 'email' | 'code';
type Working = 'google' | 'send' | 'verify' | null;

/** The door animation: short, readable, and overridden by reduced motion. */
const TRAVEL_MS = 240;
const UNLOCK_MS = 380;
const CHECK_MS = 560;
const COOLDOWN_SECONDS = 60;
const INTRO_KEY = 'memorisle:auth-intro';

function delay(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function reducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function tapFeedback() {
  try {
    navigator.vibrate?.(8);
  } catch {
    // Haptics are a bonus, never a requirement.
  }
}

function rawMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return '';
}

function validateEmail(value: string) {
  if (!value) return 'Enter your email address first.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'That email address does not look right.';
  return '';
}

function describeSendError(error: unknown) {
  const text = rawMessage(error).toLowerCase();
  if (text.includes('captcha')) {
    return 'Please complete the check below, then try again.';
  }
  if (text.includes('rate limit') || text.includes('too many') || text.includes('only request this after')) {
    return 'A code was requested moments ago. Wait a minute, then try again.';
  }
  if (text.includes('duplicate key') || text.includes('users_email_key') || text.includes('already exists')) {
    return 'That email was linked to an older account that was removed. Try again in a moment, or use a different email.';
  }
  if (text.includes('signups not allowed') || text.includes('not allowed for otp') || text.includes('signups')) {
    return 'New account sign-up is switched off right now. Try again later or use Google.';
  }
  if (text.includes('invalid') && text.includes('email')) {
    return 'That email address does not look right. Check it and try again.';
  }
  if (
    text.includes('error sending') ||
    text.includes('failed to send') ||
    text.includes('smtp') ||
    text.includes('email address not authorized') ||
    text.includes('unexpected_failure') ||
    text.includes('database error')
  ) {
    return 'We could not send the code email just now. Wait a minute and try again, or use Continue with Google.';
  }
  return 'We could not send that code. Wait a moment and try again — or use Continue with Google.';
}

function describeVerifyError(error: unknown) {
  const text = rawMessage(error).toLowerCase();
  if (text.includes('captcha')) {
    return 'Please complete the check below, then try again.';
  }
  if (text.includes('expired')) return 'That code has expired. Request a new one.';
  if (text.includes('rate limit') || text.includes('too many')) {
    return 'Too many attempts. Wait a moment, then try again.';
  }
  if (text.includes('invalid') || text.includes('token')) {
    return 'That code is not right or has expired. Check the six digits and try again.';
  }
  return 'We could not verify that code. Please try again.';
}

function describeGoogleError(error: unknown) {
  const text = rawMessage(error).toLowerCase();
  if (text.includes('not configured')) {
    return 'Google sign-in is not set up on the server yet. Use Continue with Email for now.';
  }
  if (text.includes('invalid or has expired') || text.includes('expired')) {
    return 'That Google sign-in expired. Try again.';
  }
  if (text.includes('cancelled')) return 'Google sign-in was cancelled.';
  if (text.includes('audience') || text.includes('invalid token') || text.includes('invalid jwt') || text.includes('not valid for this app')) {
    return 'Google sign-in is not configured for this site yet. Make sure the same Google Client ID is set in Supabase, in the google-signin function and in VITE_GOOGLE_CLIENT_ID.';
  }
  if (text.includes('provider') || text.includes('not enabled') || text.includes('unsupported')) {
    return 'Google sign-in is not switched on in Supabase yet. Use Continue with Email for now.';
  }
  if (text.includes('secure (https)')) return 'Google sign-in needs a secure (https) connection.';
  return 'Google sign-in could not be completed. Try again, or use Continue with Email.';
}

/** Public Google OAuth Web client ID (safe in the browser bundle). */
const GOOGLE_CLIENT_ID = ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '').trim();

function GoogleMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

const SPLASH_SPRITE_PX = 64;
const SPLASH_TRAVEL_CSS = 150;
const SPLASH_LIFT_CSS = -3;
/** Cruise distance in the atlas's logical space; duration follows distance. */
const SPLASH_TRAVEL_LOGICAL = SPLASH_TRAVEL_CSS * (EXPLORER_CANVAS.h / SPLASH_SPRITE_PX);
const SPLASH_TRAVEL_S = SPLASH_TRAVEL_LOGICAL / EXPLORER_GAIT.speed;
const SPLASH_HOLD_S = 0.4;
const SPLASH_EXIT_S = 0.55;
const splashExitEase = cubicBezier(0.76, 0, 0.24, 1);

/**
 * The first-visit splash. ONE requestAnimationFrame timeline drives every
 * pixel: Pippin's constant-cadence cruise, the flowing route dashes, the logo
 * and tag entrance, the 400 ms hold after arrival and the exit slide. The
 * looping dashes finish exactly two cycles on arrival and stop before the
 * slide can begin, so the exit never cuts a loop mid-cycle.
 */
function RouteIntro({ onDone }: { onDone: () => void }) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const overlayRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  const routeRef = useRef<SVGPathElement>(null);
  const pandaLayerRef = useRef<HTMLDivElement>(null);
  const pandaRunRef = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLParagraphElement>(null);
  const canvasRef = useRef<ExplorerCanvasHandle>(null);
  const skipRef = useRef(false);

  const skip = useCallback(() => {
    skipRef.current = true;
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        skipRef.current = true;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const exitStart = SPLASH_TRAVEL_S + SPLASH_HOLD_S;
    let raf = 0;
    let last = performance.now();
    let elapsed = 0;
    let lastFrame = -1;
    let finished = false;

    const paint = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      elapsed += dt;
      if (skipRef.current) {
        skipRef.current = false;
        elapsed = Math.max(elapsed, exitStart);
      }

      const travel = clamp01(elapsed / SPLASH_TRAVEL_S);
      const distance = SPLASH_TRAVEL_LOGICAL * travel;
      const frame = explorerDistanceToFrame('right', distance);
      if (frame !== lastFrame) {
        lastFrame = frame;
        canvasRef.current?.paintDistance('right', distance);
      }
      if (pandaRunRef.current) {
        pandaRunRef.current.style.transform = `translate3d(${(SPLASH_TRAVEL_CSS * travel).toFixed(2)}px, ${(SPLASH_LIFT_CSS * travel).toFixed(2)}px, 0)`;
      }
      if (routeRef.current) {
        // Two whole dash cycles while Pippin is in motion; zero offset and
        // no further updates once he arrives.
        routeRef.current.style.strokeDashoffset = travel < 1 ? (-22 * ((travel * 2) % 1)).toFixed(2) : '0';
      }
      if (logoRef.current) {
        const logo = easeOutBack(clamp01(elapsed / 0.55));
        logoRef.current.style.opacity = clamp01(elapsed / 0.22).toFixed(3);
        logoRef.current.style.transform = `translate3d(0, ${lerp(14, 0, logo).toFixed(2)}px, 0) scale(${lerp(0.9, 1, logo).toFixed(3)})`;
      }
      if (pandaLayerRef.current) {
        pandaLayerRef.current.style.opacity = clamp01(elapsed / 0.3).toFixed(3);
      }
      if (tagRef.current) {
        const tag = clamp01((elapsed - 0.55) / 0.45);
        const eased = easeOutBack(tag);
        tagRef.current.style.opacity = tag.toFixed(3);
        tagRef.current.style.transform = `translate3d(0, ${lerp(8, 0, eased).toFixed(2)}px, 0) scale(${lerp(0.96, 1, eased).toFixed(3)})`;
      }

      const exit = clamp01((elapsed - exitStart) / SPLASH_EXIT_S);
      if (overlayRef.current) {
        overlayRef.current.style.transform = `translate3d(0, ${(-100 * splashExitEase(exit)).toFixed(3)}%, 0)`;
      }
      if (exit >= 1) {
        if (!finished) {
          finished = true;
          onDoneRef.current();
        }
        return;
      }
      raf = requestAnimationFrame(paint);
    };

    paint(last);
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      ref={overlayRef}
      data-testid="auth-intro"
      role="status"
      aria-label="Opening Memorisle"
      onClick={skip}
      className="fixed inset-0 z-[70] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-background will-change-transform"
    >
      <div className="atlas-grid atlas-fade pointer-events-none absolute inset-0 opacity-50" aria-hidden />
      <div className="relative flex flex-col items-center px-6">
        <div ref={logoRef} className="flex items-center gap-3" style={{ opacity: 0 }}>
          <img
            src="/logo-mark.png"
            alt=""
            aria-hidden
            className="size-16 rounded-[18px] object-cover shadow-[0_6px_0_rgba(34,47,42,.18)]"
          />
          <img src="/wordmark.png" alt="Memorisle" className="h-[46px] w-auto" />
        </div>
        <div className="relative mt-5 h-[92px] w-[300px]">
          <svg viewBox="0 0 300 92" className="absolute inset-0 h-full w-full" fill="none" aria-hidden>
            <path
              ref={routeRef}
              className="auth-intro-route"
              d="M18 66 C 72 12 132 86 190 44 C 220 22 250 34 284 50"
              stroke="#B85E3B"
              strokeOpacity=".6"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="18" cy="66" r="5" fill="#B85E3B" opacity=".75" />
            <circle cx="284" cy="50" r="5" fill="#5C7A5E" />
          </svg>
          <div ref={pandaLayerRef} className="absolute left-0 top-0" style={{ opacity: 0 }}>
            <div ref={pandaRunRef} className="will-change-transform">
              <ExplorerCanvas
                ref={canvasRef}
                segments={['right']}
                className="h-[64px] w-auto drop-shadow-[0_8px_10px_rgba(34,47,42,.18)]"
              />
            </div>
          </div>
        </div>
        <p ref={tagRef} className="mt-3 font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground" style={{ opacity: 0 }}>
          A field guide for your notes
        </p>
      </div>
    </div>
  );
}

function AuthPoster() {
  return (
    <aside className="relative hidden overflow-hidden border-r-2 border-border/70 lg:flex lg:flex-col lg:justify-between">
      <div
        className="absolute inset-0 bg-[radial-gradient(120%_95%_at_18%_6%,hsl(var(--secondary)/.95),hsl(var(--background))_58%,hsl(var(--card))_100%)]"
        aria-hidden
      />
      <div className="atlas-grid atlas-fade pointer-events-none absolute inset-0 opacity-55" aria-hidden />

      <div className="relative z-10 px-12 py-10 xl:px-16">
        <BrandMark size="md" />
      </div>

      <div className="relative z-10 px-12 xl:px-16">
        <p className="inline-flex -rotate-2 items-center gap-2 rounded-full border-2 border-foreground/80 bg-card px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-foreground shadow-[0_3px_0_hsl(var(--foreground))]">
          <Compass className="size-3 text-accent" /> A calmer way to study
        </p>
        <h2 className="mt-6 max-w-[13ch] font-display text-[clamp(3.3rem,5.3vw,5rem)] leading-[.87] tracking-[-0.05em]">
          Every page has a <em className="text-primary">place</em> on the map.
        </h2>
        <p className="mt-6 max-w-[42ch] text-[15px] leading-relaxed text-muted-foreground">
          Drop in a PDF or a photo of your notes. Memorisle turns them into quiz-sized islands and walks you through
          what to review next.
        </p>

        <div className="relative mt-7 h-[232px] max-w-[520px]" aria-hidden>
          <svg viewBox="0 0 520 232" className="absolute inset-0 h-full w-full" fill="none">
            <path
              className="dash-flow"
              d="M28 178 C 108 96 178 206 268 150 C 330 110 388 86 486 104"
              stroke="#B85E3B"
              strokeOpacity=".5"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray="5 9"
            />
            <circle cx="28" cy="178" r="6" fill="#B85E3B" opacity=".7" />
            <circle cx="486" cy="104" r="6" fill="#5C7A5E" />
          </svg>

          <div className="float-soft absolute right-2 top-0 w-[196px] -rotate-3 rounded-[18px] border-2 border-border bg-card p-2 shadow-[0_6px_0_hsl(var(--border))]">
            <IslandScene theme="meadow" showStars={false} className="h-[112px] w-full rounded-[12px]" />
            <p className="mt-2 px-1 font-mono text-[8px] uppercase tracking-[0.14em] text-muted-foreground">
              Cell biology · 3 zones mapped
            </p>
          </div>
          <div className="float-soft float-soft-delay absolute bottom-0 left-2 w-[164px] rotate-2 rounded-[16px] border-2 border-border bg-card p-2 shadow-[0_6px_0_hsl(var(--border))]">
            <IslandScene theme="desert" showStars={false} className="h-[90px] w-full rounded-[10px]" />
            <p className="mt-2 px-1 font-mono text-[8px] uppercase tracking-[0.14em] text-muted-foreground">
              Organic chemistry · 2 of 5
            </p>
          </div>
          <div className="absolute left-[44%] top-[34%] -translate-x-1/2">
            <ExplorerTurn
              turnCycle="4.8s"
              travelCss={160}
              liftLogical={8}
              className="h-[92px] w-auto drop-shadow-[0_10px_12px_rgba(34,47,42,.16)]"
            />
          </div>
          <div className="wiggle-soft absolute left-1 top-3 rounded-[10px] border border-border bg-background px-2.5 py-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-primary shadow-sm">
            Active recall
          </div>
          <div className="pop-in absolute bottom-6 right-0 rotate-[4deg] rounded-[10px] border border-accent/30 bg-accent/10 px-2.5 py-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-accent shadow-sm">
            1 · 3 · 7 day reviews
          </div>
        </div>
      </div>

      <div className="relative z-10 flex flex-wrap items-center gap-x-4 gap-y-2 px-12 py-9 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground xl:px-16">
        <span className="inline-flex items-center gap-1.5">
          <LockKeyhole className="size-3" /> Private notes bucket
        </span>
        <span aria-hidden>·</span>
        <span>Free to start</span>
        <span aria-hidden>·</span>
        <span>No passwords</span>
      </div>
    </aside>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const { enabled, loading, session, sendEmailCode, verifyEmailCode, signInWithGoogleIdToken } = useAuth();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState<Working>(null);
  const [phase, setPhase] = useState<ForgePhase>('idle');
  const [cooldown, setCooldown] = useState(0);
  const [shakeTick, setShakeTick] = useState(0);
  const [finishingGoogle, setFinishingGoogle] = useState(false);
  const [googlePhase, setGooglePhase] = useState<ForgePhase>('idle');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  const captchaTokenRef = useRef<string | null>(null);
  const captchaWaiterRef = useRef<((token: string) => void) | null>(null);
  const handleCaptchaToken = useCallback((token: string | null) => {
    captchaTokenRef.current = token;
    setCaptchaToken(token);
    if (token && captchaWaiterRef.current) {
      const resolve = captchaWaiterRef.current;
      captchaWaiterRef.current = null;
      resolve(token);
    }
  }, []);
  const resetCaptcha = useCallback(() => {
    captchaTokenRef.current = null;
    setCaptchaToken(null);
    setCaptchaReset((value) => value + 1);
  }, []);
  /** When CAPTCHA is enabled the Google return leg waits for the check. */
  const awaitCaptchaToken = useCallback(async () => {
    if (!captchaEnabled) return undefined;
    if (captchaTokenRef.current) return captchaTokenRef.current;
    return new Promise<string>((resolve) => {
      captchaWaiterRef.current = resolve;
    });
  }, []);
  const sendForge = useForgePhase(900);
  const googleCallbackSeen = useRef(false);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const [showIntro, setShowIntro] = useState(() => {
    try {
      return !reducedMotion() && window.sessionStorage.getItem(INTRO_KEY) !== '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    applyAppMeta(APP_SHELL_META.title, APP_SHELL_META.description);
  }, []);

  const dismissIntro = useCallback(() => {
    try {
      window.sessionStorage.setItem(INTRO_KEY, '1');
    } catch {
      // Private mode: the intro just replays next time.
    }
    setShowIntro(false);
  }, []);

  // If the preference flips while the splash is up, drop straight to the form.
  useEffect(() => {
    if (prefersReducedMotion && showIntro) dismissIntro();
  }, [prefersReducedMotion, showIntro, dismissIntro]);

  const finishEntry = useCallback(async (startedAt: number, setStage: (stage: ForgePhase) => void) => {
    const reduced = reducedMotion();
    if (!reduced) {
      const remaining = TRAVEL_MS - (performance.now() - startedAt);
      if (remaining > 0) await delay(remaining);
    }
    setStage('unlocking');
    await delay(reduced ? 120 : UNLOCK_MS);
    setStage('done');
    await delay(reduced ? 220 : CHECK_MS);
    navigate('/app', { replace: true });
  }, [navigate]);

  // Returning from Google: trade the authorization code for an ID token,
  // create the Supabase session, and let the Google button finish the forge
  // sequence (pencil route → lock opens → check stamp) before entering /app.
  // Layout effect so the idle button never paints for a frame on the return
  // leg from Google: the forge track is already showing when /login appears.
  useLayoutEffect(() => {
    if (googleCallbackSeen.current) return;
    googleCallbackSeen.current = true;
    const callback = readGoogleCallback();
    if (callback.status === 'none') return;
    dismissIntro();
    if (callback.status === 'error') {
      setError(callback.message);
      return;
    }
    const startedAt = performance.now();
    setFinishingGoogle(true);
    setGooglePhase('working');
    void (async () => {
      try {
        const idToken = await exchangeGoogleCode(callback.code, callback.pending);
        const captcha = await awaitCaptchaToken();
        await signInWithGoogleIdToken(idToken, googleNonce(callback.pending), captcha);
        resetCaptcha();
        await finishEntry(startedAt, setGooglePhase);
      } catch (cause) {
        console.error('Memorisle Google sign-in failed:', rawMessage(cause));
        setGooglePhase('idle');
        setFinishingGoogle(false);
        setError(describeGoogleError(cause));
      }
    })();
  }, [dismissIntro, finishEntry, signInWithGoogleIdToken, awaitCaptchaToken, resetCaptcha]);

  // Back/forward cache: going to Google and pressing Back can restore this
  // page mid-click. Put the button back so the learner can try again.
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setWorking((current) => (current === 'google' ? null : current));
      setGooglePhase((current) => (current === 'idle' ? current : 'idle'));
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, []);

  useEffect(() => {
    if (
      session &&
      phase === 'idle' &&
      googlePhase === 'idle' &&
      working !== 'verify' &&
      working !== 'google' &&
      !finishingGoogle
    ) {
      navigate('/app', { replace: true });
    }
  }, [navigate, session, phase, googlePhase, working, finishingGoogle]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step !== 'code') return undefined;
    const frame = window.requestAnimationFrame(() => codeInputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [step]);

  const busy = loading || working !== null || finishingGoogle;
  const clearFeedback = () => {
    setNotice('');
    setError('');
  };

  const sendCode = async () => {
    if (busy || !enabled) return;
    const value = email.trim().toLowerCase();
    const emailError = validateEmail(value);
    if (emailError) {
      setError(emailError);
      return;
    }
    if (captchaEnabled && !captchaTokenRef.current) {
      setError('Please complete the check below, then try again.');
      return;
    }
    setWorking('send');
    sendForge.begin();
    tapFeedback();
    clearFeedback();
    const startedAt = performance.now();
    try {
      await sendEmailCode(value, captchaTokenRef.current ?? undefined);
      const reduced = reducedMotion();
      if (!reduced) {
        const remaining = TRAVEL_MS - (performance.now() - startedAt);
        if (remaining > 0) await delay(remaining);
      }
      sendForge.succeed();
      // Let the "Code sent" stamp land before sliding to the code card.
      await delay(reduced ? 120 : CHECK_MS);
      sendForge.fail();
      setEmail(value);
      setCode('');
      setStep('code');
      setCooldown(COOLDOWN_SECONDS);
      setNotice(`Code sent to ${value}.`);
    } catch (cause) {
      sendForge.fail();
      console.error('Memorisle sign-in code request failed:', rawMessage(cause));
      setError(describeSendError(cause));
    } finally {
      resetCaptcha();
      setWorking(null);
    }
  };

  const resendCode = async () => {
    if (cooldown > 0 || busy) return;
    if (captchaEnabled && !captchaTokenRef.current) {
      setError('Please complete the check below, then try again.');
      return;
    }
    setWorking('send');
    tapFeedback();
    clearFeedback();
    try {
      await sendEmailCode(email, captchaTokenRef.current ?? undefined);
      setCode('');
      setCooldown(COOLDOWN_SECONDS);
      setNotice('A new code is on its way.');
    } catch (cause) {
      setError(describeSendError(cause));
    } finally {
      resetCaptcha();
      setWorking(null);
    }
  };

  const verifyCode = async (candidate?: string) => {
    const token = (candidate ?? code).replace(/\D/g, '').slice(0, 6);
    if (working === 'verify' || phase !== 'idle') return;
    if (token.length !== 6) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    if (captchaEnabled && !captchaTokenRef.current) {
      setError('Please complete the check below, then try again.');
      return;
    }
    setWorking('verify');
    setPhase('working');
    const startedAt = performance.now();
    tapFeedback();
    clearFeedback();
    try {
      await verifyEmailCode(email, token, captchaTokenRef.current ?? undefined);
      setNotice('You’re in. Opening your map…');
      await finishEntry(startedAt, setPhase);
    } catch (cause) {
      setPhase('idle');
      setError(describeVerifyError(cause));
      setCode('');
      setShakeTick((value) => value + 1);
    } finally {
      resetCaptcha();
      setWorking(null);
    }
  };

  const continueWithGoogle = async () => {
    if (busy || !enabled) return;
    tapFeedback();
    clearFeedback();
    if (!GOOGLE_CLIENT_ID) {
      setError('Google sign-in is not configured on this build yet. Add VITE_GOOGLE_CLIENT_ID and redeploy.');
      return;
    }
    setWorking('google');
    setGooglePhase('working');
    try {
      // Let the forge track register before leaving for Google; the page
      // unloads here and reloads /login?code=… when Google sends us back.
      if (!reducedMotion()) await delay(TRAVEL_MS);
      await beginGoogleSignIn(GOOGLE_CLIENT_ID);
    } catch (cause) {
      console.error('Memorisle Google sign-in could not start:', rawMessage(cause));
      setGooglePhase('idle');
      setError(describeGoogleError(cause));
      setWorking(null);
    }
  };

  const handleCodeChange = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    setError('');
    if (digits.length === 6) void verifyCode(digits);
  };

  const goToEmail = () => {
    if (working === 'verify' || phase !== 'idle') return;
    setStep('email');
    setCode('');
    setCooldown(0);
    clearFeedback();
  };

  const codeDigits = Array.from({ length: 6 }, (_, index) => code[index] ?? '');
  const verifying = working === 'verify' || phase !== 'idle';

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-background">
      <div
        className="pointer-events-none absolute -left-24 top-10 size-72 rounded-full bg-secondary/50 blur-3xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -right-20 bottom-0 size-80 rounded-full bg-primary/10 blur-3xl"
        aria-hidden
      />

      <div className="relative mx-auto grid min-h-[100dvh] w-full max-w-[1260px] lg:grid-cols-[1.04fr_.96fr]">
        <AuthPoster />

        <div className="flex items-center justify-center px-5 py-12 sm:px-8 lg:px-10">
          <div className="relative w-full max-w-[460px]">
            {/* The panda host peeks over the card. Both pose layers stay mounted
                and cross-fade; the hidden one pauses rather than rebuilding. */}
            <div className="pointer-events-none absolute -top-[86px] right-8 hidden select-none sm:block" aria-hidden>
              <div className="float-soft relative h-[96px] w-[96px]">
                <motion.div
                  className="absolute inset-0 flex items-end justify-center"
                  animate={{ opacity: step === 'email' ? 1 : 0, scale: step === 'email' ? 1 : 0.94 }}
                  transition={prefersReducedMotion ? { duration: 0 } : SPRINGS.snappy}
                >
                  <RedPanda
                    pose="welcome"
                    active={step === 'email'}
                    className="h-[96px] w-auto drop-shadow-[0_10px_12px_rgba(34,47,42,.18)]"
                  />
                </motion.div>
                <motion.div
                  className="absolute inset-0 flex items-end justify-center"
                  animate={{ opacity: step === 'code' ? 1 : 0, scale: step === 'code' ? 1 : 0.94 }}
                  transition={prefersReducedMotion ? { duration: 0 } : SPRINGS.snappy}
                >
                  <RedPanda
                    pose="study"
                    active={step === 'code'}
                    className="h-[96px] w-auto drop-shadow-[0_10px_12px_rgba(34,47,42,.18)]"
                  />
                </motion.div>
              </div>
            </div>

            <div className="relative rounded-[30px] border-2 border-border bg-card p-6 shadow-[0_8px_0_hsl(var(--border)/.75),0_34px_70px_-44px_rgba(34,47,42,.55)] sm:p-9">
              <BrandMark size="md" className="mb-8 lg:hidden" />

              <div className="grid">
              <AnimatePresence initial={false} mode="sync">
                {step === 'email' ? (
                  <motion.div
                    key="email"
                    data-login-panel="email"
                    className="col-start-1 row-start-1"
                    initial={prefersReducedMotion ? false : { opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, x: -16 }}
                    transition={prefersReducedMotion ? { duration: 0 } : SPRINGS.snappy}
                  >
                    <p className="field-label text-accent">Step 1 of 2 · Email</p>
                    <h1 className="mt-3 font-display text-[clamp(2.4rem,5vw,3.15rem)] leading-[.94] tracking-[-0.045em]">
                      Where should we send your <em className="text-primary">code?</em>
                    </h1>
                    <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                      One code signs you in — or starts your map if you’re new. No password to remember.
                    </p>

                    <div className="mt-7 space-y-4">
                      <ForgeActionButton
                        type="button"
                        phase={googlePhase}
                        onClick={() => void continueWithGoogle()}
                        disabled={busy || !enabled}
                        testId="button-continue-google"
                        tone="pop-light"
                        marker="entry"
                        workingLabel={finishingGoogle ? 'Finishing Google sign-in' : 'Taking you to Google'}
                        unlockLabel="Map unlocked"
                        doneLabel="You’re in"
                        idle={
                          <>
                            <GoogleMark className="size-[18px]" /> Continue with Google
                          </>
                        }
                      />

                      <div className="flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/70">
                        <span className="h-px flex-1 bg-border" />
                        or use email
                        <span className="h-px flex-1 bg-border" />
                      </div>

                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          void sendCode();
                        }}
                        noValidate
                      >
                        <label htmlFor="login-email" className="mb-2 block text-xs font-semibold text-foreground/70">
                          Email address
                        </label>
                        <input
                          id="login-email"
                          type="email"
                          required
                          autoComplete="email"
                          disabled={busy || !enabled}
                          value={email}
                          onChange={(event) => {
                            setEmail(event.target.value);
                            clearFeedback();
                          }}
                          data-testid="input-login-email"
                          placeholder="you@example.com"
                          className="mb-3 w-full rounded-2xl border-2 border-border bg-background px-4 py-3.5 text-base outline-none transition-colors placeholder:text-muted-foreground/45 focus:border-primary disabled:opacity-50"
                        />
                        {captchaEnabled && (
                          <div className="mb-3">
                            <CaptchaWidget resetKey={captchaReset} onToken={handleCaptchaToken} />
                          </div>
                        )}
                        <ForgeActionButton
                          type="submit"
                          phase={sendForge.phase}
                          disabled={busy || !enabled}
                          testId="button-continue-email"
                          tone="pop-primary"
                          marker="entry"
                          workingLabel="Sending your code"
                          doneLabel="Code sent"
                          idle={
                            <>
                              Continue with Email <ArrowRight className="btn-pop-arrow size-4" />
                            </>
                          }
                        />
                      </form>
                    </div>

                    <p className="mt-5 text-center text-[11px] leading-relaxed text-muted-foreground">
                      By continuing you agree to our{' '}
                      <a href="/terms" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2 hover:text-foreground">
                        Terms
                      </a>{' '}
                      and{' '}
                      <a href="/privacy" target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2 hover:text-foreground">
                        Privacy Policy
                      </a>
                      .
                    </p>
                  </motion.div>
                ) : (
                  <motion.div
                    key="code"
                    data-login-panel="code"
                    className="col-start-1 row-start-1"
                    initial={prefersReducedMotion ? false : { opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReducedMotion ? undefined : { opacity: 0, x: -16 }}
                    transition={prefersReducedMotion ? { duration: 0 } : SPRINGS.snappy}
                  >
                    <button
                      type="button"
                      onClick={goToEmail}
                      disabled={verifying}
                      data-testid="button-change-email"
                      className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                    >
                      <ArrowLeft className="size-3.5" /> Use a different email
                    </button>

                    <p className="field-label text-accent">Step 2 of 2 · Check your inbox</p>
                    <h1 className="mt-3 font-display text-[clamp(2.4rem,5vw,3.15rem)] leading-[.94] tracking-[-0.045em]">
                      Check your <em className="text-primary">inbox.</em>
                    </h1>
                    <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                      We sent a 6-digit code to <span className="font-semibold text-foreground">{email}</span>. New here?
                      Verifying creates your account and first map. Returning? It takes you straight back.
                    </p>

                    <form
                      className="mt-7"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void verifyCode();
                      }}
                    >
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <label htmlFor="login-code" className="text-xs font-semibold text-foreground/70">
                          6-digit code
                        </label>
                        <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground/70">
                          <KeyRound className="size-3" /> Expires in 10 minutes
                        </span>
                      </div>

                      <div className="relative rounded-[18px] focus-within:ring-4 focus-within:ring-primary/10">
                        <div key={shakeTick} className={`flex items-stretch gap-2 ${shakeTick > 0 ? 'shake-x' : ''}`} aria-hidden>
                          {codeDigits.map((digit, index) => {
                            const active = index === code.length && !verifying;
                            return (
                              <span
                                key={index}
                                className={`grid h-[58px] flex-1 place-items-center rounded-[14px] border-2 font-mono text-2xl font-medium transition-all ${
                                  digit
                                    ? 'border-primary bg-background text-foreground'
                                    : active
                                      ? 'border-primary/70 bg-background text-muted-foreground/40'
                                      : 'border-border bg-background/70 text-muted-foreground/30'
                                }`}
                              >
                                {digit || '·'}
                              </span>
                            );
                          })}
                        </div>
                        <input
                          ref={codeInputRef}
                          id="login-code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          pattern="[0-9]*"
                          maxLength={6}
                          disabled={verifying}
                          value={code}
                          onChange={(event) => handleCodeChange(event.target.value)}
                          data-testid="input-login-code"
                          data-text-size
                          aria-describedby="code-hint"
                          className="absolute inset-0 h-full w-full cursor-text rounded-[14px] bg-transparent text-center font-mono text-2xl tracking-[0.5em] text-transparent opacity-0 outline-none disabled:cursor-wait"
                        />
                      </div>
                      <p id="code-hint" className="mt-2 text-xs text-muted-foreground">
                        Type or paste the six digits — we’ll check them automatically.
                      </p>

                      {captchaEnabled && (
                        <div className="mt-4">
                          <CaptchaWidget resetKey={captchaReset} onToken={handleCaptchaToken} />
                        </div>
                      )}

                      <ForgeActionButton
                        phase={phase}
                        onClick={() => void verifyCode()}
                        disabled={verifying || code.length !== 6}
                        testId="button-verify-code"
                        marker="entry"
                        workingLabel="Checking the seal"
                        unlockLabel="Map unlocked"
                        doneLabel="You’re in"
                        className="mt-5"
                        idle={
                          <>
                            Verify &amp; open my map <KeyRound className="size-4" />
                          </>
                        }
                      />
                    </form>

                    <div className="mt-4 flex items-center justify-between gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => void resendCode()}
                        disabled={cooldown > 0 || busy}
                        data-testid="button-resend-code"
                        data-busy={working === 'send'}
                        className="font-semibold text-primary transition-colors hover:text-accent disabled:opacity-50"
                      >
                        {cooldown > 0
                          ? `Resend in ${cooldown}s`
                          : working === 'send'
                            ? 'Sending…'
                            : 'Resend code'}
                      </button>
                      <span className="text-muted-foreground/70">Didn’t get it? Check spam too.</span>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              </div>

              {!enabled && (
                <p role="alert" className="mt-5 rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs leading-relaxed text-destructive">
                  Add the Supabase URL and anon key to enable secure sign-in.
                </p>
              )}

              {notice && !error && (
                <p
                  role="status"
                  data-testid="text-login-notice"
                  className="mt-4 flex items-start gap-2 rounded-xl bg-primary/10 px-3 py-2 text-xs leading-relaxed text-primary"
                >
                  <Sparkles className="mt-0.5 size-3.5 shrink-0" /> {notice}
                </p>
              )}
              {error && (
                <div
                  role="alert"
                  data-testid="text-login-error"
                  className="mt-4 flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs leading-relaxed text-destructive"
                >
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                  <p>{error}</p>
                </div>
              )}
            </div>

            <p className="mt-6 flex items-center justify-center gap-1.5 text-center font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground/80">
              <LockKeyhole className="size-3" /> Your study space stays yours
            </p>
          </div>
        </div>
      </div>

      {showIntro && !prefersReducedMotion && <RouteIntro onDone={dismissIntro} />}
    </div>
  );
}

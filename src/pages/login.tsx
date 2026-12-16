import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Mail } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ForgeActionButton, type ForgePhase } from '@/components/forge-action-button';
import { applyAppMeta } from '@/public/meta';
import { APP_SHELL_META } from '@/public/site';
import { useAuth } from '@/lib/auth';

type Mode = 'signin' | 'signup';
type Step = 'form' | 'code' | 'confirm';

const MIN_PASSWORD = 6;
const MAX_PASSWORD = 72;
/** The route takes about a second; the lock and stamp hold long enough to read. */
const TRAVEL_MS = 1100;
const UNLOCK_MS = 420;
const CHECK_MS = 650;

function delay(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function reducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/** A tiny tactile tick when a slow action starts. No-op on unsupported devices. */
function tapFeedback() {
  try {
    navigator.vibrate?.(8);
  } catch {
    // Vibration is a bonus, never a requirement.
  }
}

function rawMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return '';
}

function describeSendError(error: unknown, mode: Mode) {
  const text = rawMessage(error).toLowerCase();
  if (text.includes('rate limit') || text.includes('too many') || text.includes('only request this after')) {
    return 'A code was requested moments ago. Wait a minute, then try again.';
  }
  if (text.includes('signups not allowed') || text.includes('not allowed for otp')) {
    return mode === 'signin'
      ? 'If an account exists for that email, a code is on its way.'
      : 'New account creation is disabled for this Supabase project.';
  }
  if (text.includes('invalid') && text.includes('email')) {
    return 'That email address does not look right. Check it and try again.';
  }
  if (text.includes('error sending')) {
    return 'Supabase could not deliver the email. Check the SMTP settings in your Supabase project, then try again.';
  }
  return 'We could not send that code. Please try again.';
}

function describeVerifyError(error: unknown) {
  const text = rawMessage(error).toLowerCase();
  if (text.includes('expired')) return 'That code has expired. Request a new one.';
  if (text.includes('rate limit') || text.includes('too many')) {
    return 'Too many attempts. Wait a moment, then try again.';
  }
  if (text.includes('invalid') || text.includes('token')) {
    return 'That code is not right or has expired. Check the six digits and try again.';
  }
  return 'We could not verify that code. Please try again.';
}

function describePasswordError(error: unknown, mode: Mode) {
  const text = rawMessage(error).toLowerCase();
  if (text.includes('invalid login credentials')) return 'Email or password is incorrect.';
  if (text.includes('email not confirmed')) {
    return 'Confirm your email before signing in. A 6-digit code will confirm it and sign you in at the same time.';
  }
  if (text.includes('user already registered') || text.includes('already been registered')) {
    return 'If that email already has an account, sign in instead. Otherwise check your email to finish creating it.';
  }
  if (text.includes('password should be at least')) {
    return `Use a password with at least ${MIN_PASSWORD} characters.`;
  }
  if (text.includes('password should contain')) {
    return 'Use at least one lowercase letter, one uppercase letter, and one digit.';
  }
  if (text.includes('weak password') || text.includes('pwned') || text.includes('easy to guess')) {
    return 'That password is too easy to guess. Try a longer, less common one.';
  }
  if (text.includes('rate limit') || text.includes('too many')) {
    return 'Too many attempts. Wait a moment, then try again.';
  }
  if (text.includes('signups not allowed')) {
    return 'New account creation is disabled for this Supabase project.';
  }
  if (text.includes('invalid') && text.includes('email')) {
    return 'That email address does not look right. Check it and try again.';
  }
  return mode === 'signin'
    ? 'We could not sign you in. Please try again.'
    : 'We could not create that account. Please try again.';
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { enabled, loading, session, signInWithPassword, signUpWithPassword, sendEmailCode, verifyEmailCode } = useAuth();
  const [mode, setMode] = useState<Mode>(searchParams.get('mode') === 'signup' ? 'signup' : 'signin');
  const [step, setStep] = useState<Step>('form');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState<'password' | 'send' | 'verify' | null>(null);
  const [phase, setPhase] = useState<ForgePhase>('idle');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    applyAppMeta(APP_SHELL_META.title, APP_SHELL_META.description);
  }, []);

  useEffect(() => {
    if (session && phase === 'idle') navigate('/app', { replace: true });
  }, [navigate, session, phase]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const busy = loading || working !== null;

  const clearFeedback = () => {
    setNotice('');
    setError('');
  };

  const changeMode = (next: Mode) => {
    setMode(next);
    setStep('form');
    setPassword('');
    setCode('');
    setCooldown(0);
    clearFeedback();
  };

  const goToForm = () => {
    setStep('form');
    setCode('');
    setCooldown(0);
    clearFeedback();
  };

  const validateEmail = (value: string) => {
    if (!value) return 'Enter your email address first.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'That email address does not look right.';
    return '';
  };

  const finishEntry = async (startedAt: number) => {
    const reduced = reducedMotion();
    if (!reduced) {
      const remaining = TRAVEL_MS - (performance.now() - startedAt);
      if (remaining > 0) await delay(remaining);
    }
    setPhase('unlocking');
    await delay(reduced ? 160 : UNLOCK_MS);
    setPhase('done');
    await delay(reduced ? 260 : CHECK_MS);
    navigate('/app', { replace: true });
  };

  const submitPassword = async () => {
    if (busy || !enabled) return;
    const value = email.trim().toLowerCase();
    const emailError = validateEmail(value);
    if (emailError) {
      setError(emailError);
      return;
    }
    if (!password) {
      setError('Enter your password first.');
      return;
    }
    if (mode === 'signup' && password.length < MIN_PASSWORD) {
      setError(`Use a password with at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (mode === 'signup' && !(/[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password))) {
      setError('Use at least one lowercase letter, one uppercase letter, and one digit.');
      return;
    }
    if (password.length > MAX_PASSWORD) {
      setError(`Use a password with at most ${MAX_PASSWORD} characters.`);
      return;
    }

    setWorking('password');
    setPhase('working');
    const startedAt = performance.now();
    tapFeedback();
    clearFeedback();
    try {
      if (mode === 'signin') {
        await signInWithPassword(value, password);
        setNotice('You’re in. Opening your map…');
        await finishEntry(startedAt);
      } else {
        const result = await signUpWithPassword(value, password);
        setEmail(value);
        setPassword('');
        if (result === 'signed-in') {
          setNotice('Account created. Opening your map…');
          await finishEntry(startedAt);
        } else {
          // 'existing' and 'confirm' land on the same step so the response
          // cannot be used to learn whether an email is registered.
          setStep('confirm');
          setPhase('idle');
        }
      }
    } catch (cause) {
      setPhase('idle');
      setError(describePasswordError(cause, mode));
    } finally {
      setWorking(null);
    }
  };

  const sendCode = async (options: { fromConfirm?: boolean } = {}) => {
    if (busy) return;
    const value = email.trim().toLowerCase();
    const emailError = validateEmail(value);
    if (emailError) {
      setError(emailError);
      return;
    }

    setWorking('send');
    tapFeedback();
    clearFeedback();
    try {
      await sendEmailCode(value, { createUser: mode === 'signup' });
      setEmail(value);
      setCode('');
      setStep('code');
      setCooldown(60);
      if (options.fromConfirm) setNotice('Code sent. Entering it will also confirm your email.');
    } catch (cause) {
      setError(describeSendError(cause, mode));
    } finally {
      setWorking(null);
    }
  };

  const resendCode = async () => {
    if (cooldown > 0 || busy) return;
    setWorking('send');
    tapFeedback();
    clearFeedback();
    try {
      await sendEmailCode(email, { createUser: mode === 'signup' });
      setCode('');
      setCooldown(60);
      setNotice('A new code is on its way.');
    } catch (cause) {
      setError(describeSendError(cause, mode));
    } finally {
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

    setWorking('verify');
    setPhase('working');
    const startedAt = performance.now();
    tapFeedback();
    clearFeedback();
    try {
      await verifyEmailCode(email, token);
      setNotice('You’re in. Opening your map…');
      await finishEntry(startedAt);
    } catch (cause) {
      setPhase('idle');
      setError(describeVerifyError(cause));
      setCode('');
    } finally {
      setWorking(null);
    }
  };

  const handleCodeChange = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 6);
    setCode(digits);
    setError('');
    if (digits.length === 6) void verifyCode(digits);
  };

  const heading = mode === 'signin' ? 'Return to your map.' : 'Start your map.';
  const eyebrow = mode === 'signin' ? 'Welcome back' : 'New here';

  return (
    <div className="min-h-[100dvh] bg-background">
      <div className="mx-auto flex min-h-[100dvh] max-w-[1200px] flex-col lg:flex-row">
        <div className="hidden flex-1 flex-col justify-between px-6 py-7 sm:px-12 lg:flex lg:px-16">
          <div>
            <div className="flex items-center gap-3">
              <img src="/logo-mark.png" alt="" aria-hidden className="size-9 rounded-[9px] object-cover" />
              <span className="text-[15px] font-semibold tracking-[-0.03em]">Memorisle</span>
            </div>
            <div className="mt-24 max-w-md lg:mt-32">
              <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
                A calmer way to study
              </p>
              <h1 className="font-display text-6xl leading-[.9] tracking-[-0.05em] sm:text-7xl">
                Make your<br />
                <em className="text-primary">progress</em>
                <br />visible.
              </h1>
              <p className="mt-7 max-w-sm text-sm leading-relaxed text-muted-foreground">
                Turn the notes you already own into a personal map of ideas. Pick up exactly where you left off.
              </p>
            </div>
          </div>
          <p className="mt-16 text-xs text-muted-foreground">Private by design. Focused by default.</p>
        </div>

        <div className="flex w-full flex-1 items-center bg-sidebar px-6 py-16 text-sidebar-foreground sm:px-12 lg:w-[46%] lg:flex-none lg:px-16">
          <div className="w-full max-w-sm">
            <div className="mb-10 flex items-center gap-3 lg:hidden">
              <img src="/logo-mark.png" alt="" aria-hidden className="size-9 rounded-[9px] object-cover" />
              <span className="text-[15px] font-semibold tracking-[-0.03em]">Memorisle</span>
            </div>

            {step === 'form' && (
              <>
                <div
                  role="group"
                  aria-label="Account access"
                  className="mb-8 grid grid-cols-2 gap-1 rounded-full border border-sidebar-border/70 bg-sidebar-foreground/[0.04] p-1"
                >
                  {([
                    ['signin', 'Sign in'],
                    ['signup', 'Create account'],
                  ] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => changeMode(value)}
                      aria-pressed={mode === value}
                      data-testid={`tab-${value}`}
                      className={`rounded-full px-3 py-2 text-xs font-semibold transition-colors ${
                        mode === value
                          ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                          : 'text-sidebar-foreground/60 hover:text-sidebar-foreground'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-sidebar-foreground/50">
                  {eyebrow}
                </p>
                <h2 className="mb-4 font-display text-4xl tracking-tight">{heading}</h2>
                <p className="mb-8 text-sm leading-relaxed text-sidebar-foreground/60">
                  {!enabled
                    ? 'Add the Supabase URL and anon key to enable secure sign-in.'
                    : mode === 'signin'
                      ? 'Sign in with your password, or use a one-time code if you’d rather not type one.'
                      : 'Create a password, or skip it and sign up with a one-time email code.'}
                </p>

                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitPassword();
                  }}
                  onKeyDown={(event) => {
                    // The entry button is a phase button, not a submit button, so restore
                    // Enter-to-submit for the two-field form without a native submit.
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                    if ((event.target as HTMLElement).tagName !== 'INPUT') return;
                    event.preventDefault();
                    void submitPassword();
                  }}
                  noValidate
                >
                  <label htmlFor="login-email" className="mb-2 block text-xs text-sidebar-foreground/60">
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
                      setError('');
                    }}
                    data-testid="input-login-email"
                    placeholder="you@example.com"
                    className="mb-4 w-full border-b border-sidebar-border bg-transparent py-3 text-sm outline-none placeholder:text-sidebar-foreground/30 focus:border-sidebar-primary disabled:opacity-50"
                  />

                  <label htmlFor="login-password" className="mb-2 block text-xs text-sidebar-foreground/60">
                    Password
                  </label>
                  <div className="relative mb-4">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      maxLength={MAX_PASSWORD}
                      disabled={busy || !enabled}
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setError('');
                      }}
                      data-testid="input-login-password"
                      placeholder={mode === 'signup' ? `At least ${MIN_PASSWORD} characters` : 'Your password'}
                      className="w-full border-b border-sidebar-border bg-transparent py-3 pr-10 text-sm outline-none placeholder:text-sidebar-foreground/30 focus:border-sidebar-primary disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 grid w-10 place-items-center text-sidebar-foreground/40 transition-colors hover:text-sidebar-foreground"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>

                  <ForgeActionButton
                    phase={phase}
                    onClick={() => void submitPassword()}
                    disabled={busy || !enabled}
                    testId="button-login"
                    marker="entry"
                    workingLabel={mode === 'signin' ? 'Tracing your route' : 'Starting your map'}
                    doneLabel={mode === 'signin' ? 'You’re in' : 'Map started'}
                    className="mt-2"
                    idle={
                      !enabled ? (
                        'Supabase setup required'
                      ) : mode === 'signin' ? (
                        <>
                          Sign in <ArrowRight className="size-4" />
                        </>
                      ) : (
                        <>
                          Create account <ArrowRight className="size-4" />
                        </>
                      )
                    }
                  />
                </form>

                <div className="my-6 flex items-center gap-3 text-[11px] uppercase tracking-[0.14em] text-sidebar-foreground/30">
                  <span className="h-px flex-1 bg-sidebar-border/70" />
                  or
                  <span className="h-px flex-1 bg-sidebar-border/70" />
                </div>

                <ForgeActionButton
                  phase={working === 'send' ? 'working' : 'idle'}
                  onClick={() => void sendCode()}
                  disabled={busy || !enabled}
                  testId="button-use-code"
                  tone="sidebar-outline"
                  workingLabel="Sending the code"
                  idle={
                    <>
                      <Mail className="size-4" />
                      {mode === 'signin' ? 'Email me a 6-digit code' : 'Sign up with a 6-digit code'}
                    </>
                  }
                />
                <p className="mt-3 text-center text-[11px] text-sidebar-foreground/40">
                  {mode === 'signin'
                    ? 'Forgotten your password? The code gets you in without it.'
                    : 'No password to remember. The code confirms your email too.'}
                </p>
              </>
            )}

            {step === 'confirm' && (
              <>
                <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-sidebar-foreground/50">
                  Almost there
                </p>
                <h2 className="mb-4 font-display text-4xl tracking-tight">Confirm your email.</h2>
                <p className="mb-8 text-sm leading-relaxed text-sidebar-foreground/60">
                  Check your email to finish setting up your account. If you already have one, sign in instead and
                  we can email you a 6-digit code.
                </p>
                <ForgeActionButton
                  phase={working === 'send' ? 'working' : 'idle'}
                  onClick={() => void sendCode({ fromConfirm: true })}
                  disabled={busy}
                  testId="button-send-code"
                  tone="sidebar"
                  workingLabel="Sending the code"
                  idle={
                    <>
                      <Mail className="size-4" /> Email me a 6-digit code
                    </>
                  }
                />
                <button
                  type="button"
                  onClick={goToForm}
                  className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-sidebar-foreground/55 transition-colors hover:text-sidebar-foreground"
                >
                  <ArrowLeft className="size-3.5" /> Back to sign in
                </button>
              </>
            )}

            {step === 'code' && (
              <>
                <button
                  type="button"
                  onClick={goToForm}
                  className="mb-8 inline-flex items-center gap-1.5 text-xs font-semibold text-sidebar-foreground/55 transition-colors hover:text-sidebar-foreground"
                >
                  <ArrowLeft className="size-3.5" /> Use a different email
                </button>

                <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-sidebar-foreground/50">
                  Check your inbox
                </p>
                <h2 className="mb-4 font-display text-4xl tracking-tight">Enter your code.</h2>
                <p className="mb-8 text-sm leading-relaxed text-sidebar-foreground/60">
                  We sent a 6-digit code to <span className="font-semibold text-sidebar-foreground">{email}</span>. It
                  expires in about an hour.
                </p>

                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void verifyCode();
                  }}
                >
                  <label htmlFor="login-code" className="mb-2 block text-xs text-sidebar-foreground/60">
                    6-digit code
                  </label>
                  <input
                    id="login-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]*"
                    maxLength={6}
                    disabled={working === 'verify'}
                    value={code}
                    onChange={(event) => handleCodeChange(event.target.value)}
                    data-testid="input-login-code"
                    placeholder="000000"
                    aria-describedby="code-hint"
                    className="mb-4 w-full rounded-2xl border border-sidebar-border bg-sidebar-foreground/[0.06] py-4 text-center font-mono text-2xl tracking-[0.5em] outline-none placeholder:text-sidebar-foreground/20 focus:border-sidebar-primary disabled:opacity-60"
                  />
                  <p id="code-hint" className="mb-4 text-xs text-sidebar-foreground/45">
                    Paste the code or type the six digits — we’ll verify it automatically.
                  </p>
                  <ForgeActionButton
                    phase={phase}
                    onClick={() => void verifyCode()}
                    disabled={working === 'verify' || code.length !== 6}
                    testId="button-verify-code"
                    marker="entry"
                    workingLabel="Checking the seal"
                    idle={
                      <>
                        Verify and enter <KeyRound className="size-4" />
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
                    className="btn-forge font-semibold text-sidebar-foreground/65 transition-colors hover:text-sidebar-foreground disabled:opacity-50"
                  >
                    {cooldown > 0 ? `Resend in ${cooldown}s` : working === 'send' ? 'Sending…' : 'Resend code'}
                  </button>
                  <span className="text-sidebar-foreground/35">Code expires in 1 hour</span>
                </div>
              </>
            )}

            {notice && !error && (
              <p role="status" className="mt-4 text-xs text-sidebar-primary">
                {notice}
              </p>
            )}
            {error && (
              <div role="alert" className="mt-4 text-xs text-red-300">
                <p>{error}</p>
              </div>
            )}

            <div className="mt-8 flex items-center gap-2 text-xs text-sidebar-foreground/45">
              <LockKeyhole className="size-3.5" /> Your study space stays yours.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

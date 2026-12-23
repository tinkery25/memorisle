import { BookOpen, Gem, Home, LogOut, Plus, UserRound, Flame } from 'lucide-react';
import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { BrandMark, type BrandTone } from '@/components/brand';
import { useGetProfile, useRefillEnergy, useRefillEnergyWithGems } from '@/hooks/use-memorisle';
import { usePinnedBottomBar } from '@/hooks/use-pinned-bottom-bar';
import { SPRINGS } from '@/lib/motion';
import { useReducedMotion } from '@/lib/use-reduced-motion';
import { applyAppMeta } from '@/public/meta';
import { APP_SHELL_META } from '@/public/site';
import { initialsFor } from '@/lib/names';
import { ENERGY_MAX, ENERGY_REFILL_COST, energyRefillState } from '@/lib/energy';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/components/states';

export function MemorisleMark({ tone = 'dark' }: { tone?: BrandTone }) {
  return <BrandMark size="sm" tone={tone} />;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname: location } = useLocation();
  const profile = useGetProfile();
  const { enabled: authEnabled, signOut, user } = useAuth();
  const bottomBarRef = useRef<HTMLElement | null>(null);
  usePinnedBottomBar(bottomBarRef);
  useEffect(() => {
    applyAppMeta(APP_SHELL_META.title, APP_SHELL_META.description);
  }, []);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const { mutate: refillEnergy } = useRefillEnergy();
  const refillWithGems = useRefillEnergyWithGems();
  const [refillError, setRefillError] = useState('');
  const attemptedRefillFor = useRef<number | null>(null);
  const energyCost = profile.data?.energyRefillCost ?? ENERGY_REFILL_COST;
  const refillState = energyRefillState({
    energy: profile.data?.energy ?? ENERGY_MAX,
    gems: profile.data?.gems ?? 0,
    usedToday: Boolean(profile.data?.energyRefillUsedToday),
    cost: energyCost,
  });
  const refillGems = () => {
    setRefillError('');
    refillWithGems.mutate(undefined, {
      onError: (error) => setRefillError(errorMessage(error)),
    });
  };
  useEffect(() => {
    const current = profile.data;
    if (!current || current.energy >= 5) return;
    const dueAt = new Date(current.energyLastRefill).getTime() + 6 * 60 * 60 * 1000;
    if (!Number.isFinite(dueAt) || now < dueAt) return;
    if (attemptedRefillFor.current === dueAt) return;
    attemptedRefillFor.current = dueAt;
    refillEnergy(undefined, {
      onError: () => {
        attemptedRefillFor.current = null;
      },
    });
  }, [now, profile.data, refillEnergy]);
  const active = (href: string) => location === href || location.startsWith(`${href}/`);
  const initials = initialsFor(profile.data?.displayName || (profile.isLoading ? '' : user?.email) || '');
  const links = [
    { href: '/app', label: 'Home', name: 'Overview', testId: 'link-mobile-overview', icon: Home },
    { href: '/app/upload', label: 'New', name: 'New island', testId: 'link-mobile-new-island', icon: Plus },
    { href: '/app/profile', label: 'You', name: 'Profile', testId: 'link-mobile-profile', icon: UserRound },
  ];

  return (
    <div className="min-h-[100dvh] bg-background">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-[248px] flex-col justify-between bg-sidebar px-6 py-7 text-sidebar-foreground md:flex">
        <div>
          <div className="mb-16 px-1 text-sidebar-foreground"><MemorisleMark tone="light" /></div>
          <nav className="space-y-2" aria-label="Primary navigation">
            {links.map(({ href, name, icon: Icon }) => (
              <Link
                key={href}
                to={href}
                data-testid={`link-nav-${name.toLowerCase().replaceAll(' ', '-')}`}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm transition-colors ${active(href) ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground/65 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground'}`}
              >
                <Icon className="size-[18px]" strokeWidth={1.8} />
                <span>{name}</span>
              </Link>
            ))}
          </nav>
        </div>
        <div className="space-y-5">
          <div className="rounded-2xl border border-sidebar-border bg-sidebar-accent/60 p-4">
            <div className="mb-3 flex items-center justify-between text-xs text-sidebar-foreground/60">
              <span>Study energy</span><Flame className="size-3.5 text-sidebar-primary" />
            </div>
             <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-sidebar-foreground/10">
               <div className="h-full rounded-full bg-sidebar-primary transition-[width]" style={{ width: `${((profile.data?.energy ?? 0) / 5) * 100}%` }} />
            </div>
             <p className="text-xs text-sidebar-foreground/75">
               {profile.data ? `${profile.data.energy}/5 energy` : profile.isError ? 'Energy unavailable' : 'Loading energy…'}
               {profile.data && profile.data.energy < 5 && (() => {
                 const remaining = Math.max(0, new Date(profile.data.energyLastRefill).getTime() + 6 * 60 * 60 * 1000 - now);
                 const hours = Math.floor(remaining / 3_600_000);
                 const minutes = Math.floor((remaining % 3_600_000) / 60_000);
                 if (remaining <= 0) return ' · refilling…';
                 return ` · refill in ${hours}h ${minutes}m`;
               })()}
             </p>
             {refillState.state === 'used-today' && (
               <p className="mt-2 font-mono text-[9px] uppercase tracking-[0.12em] text-sidebar-foreground/45">Refilled today · back tomorrow</p>
             )}
             {(refillState.state === 'available' || refillState.state === 'insufficient') && (
               <button
                 type="button"
                 onClick={refillGems}
                 disabled={refillWithGems.isPending || refillState.state === 'insufficient'}
                 data-testid="button-sidebar-refill-energy"
                 className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-sidebar-border bg-sidebar-accent/55 px-3 py-2 text-left text-[10px] font-semibold text-sidebar-foreground transition-colors hover:bg-sidebar-accent disabled:cursor-not-allowed disabled:opacity-45"
               >
                 <span className="inline-flex items-center gap-1.5">
                   <Gem className="size-3 text-sidebar-primary" />
                   {refillWithGems.isPending
                     ? 'Refilling energy'
                     : refillState.state === 'insufficient'
                       ? 'Not enough gems'
                       : 'Refill to full'}
                 </span>
                 <span className="font-mono text-[9px] text-sidebar-foreground/55">{energyCost} gems</span>
               </button>
             )}
             {refillError && <p role="alert" className="mt-2 break-words text-[10px] leading-relaxed text-red-300">{refillError}</p>}
          </div>
          {authEnabled && (
            <button
              type="button"
              onClick={() => void signOut()}
              data-testid="button-sidebar-sign-out"
              className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm text-sidebar-foreground/65 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground"
            >
              <LogOut className="size-[18px]" strokeWidth={1.8} />
              <span>Sign out</span>
            </button>
          )}
          <p className="px-1 text-[11px] leading-relaxed text-sidebar-foreground/40">Your notes. Your islands.<br />Your way forward.</p>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border/80 bg-background/92 px-5 py-3.5 pt-[max(0.9rem,env(safe-area-inset-top))] backdrop-blur-md md:hidden">
        <MemorisleMark />
        <div className="flex items-center gap-2">
          {authEnabled && (
            <button type="button" onClick={() => void signOut()} aria-label="Sign out" data-testid="button-mobile-sign-out" className="grid size-9 place-items-center rounded-full border border-border text-muted-foreground">
              <LogOut className="size-4" />
            </button>
          )}
          <Link
            to="/app/profile"
            aria-label={profile.data?.displayName ? `Open ${profile.data.displayName}'s profile` : 'Open your profile'}
            data-testid="link-mobile-avatar"
            className="grid size-9 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground"
          >
            {initials || <UserRound className="size-4" />}
          </Link>
        </div>
      </header>
      <main className="pb-32 md:ml-[248px] md:pb-0">{children}</main>
      <nav
        ref={bottomBarRef}
        className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
        aria-label="Mobile navigation"
      >
        <div className="mx-auto flex w-full max-w-md items-stretch justify-around gap-1 rounded-[16px] border border-border bg-card/95 px-2 py-1.5 shadow-[0_1px_0_rgba(34,47,42,0.08)] backdrop-blur-xl">
          {links.map(({ href, label, name, testId }) => (
            <Link
              key={href}
              to={href}
              aria-current={active(href) ? 'page' : undefined}
              aria-label={name}
              data-testid={testId}
              className={`flex min-h-[44px] min-w-[72px] flex-1 items-center justify-center rounded-[11px] font-mono text-[9px] uppercase tracking-[0.16em] transition-colors ${active(href) ? 'text-foreground' : 'text-muted-foreground'}`}
            >
              <span className={`border-b pb-0.5 ${active(href) ? 'border-foreground' : 'border-transparent'}`}>{label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function Topline({ eyebrow, title, children }: { eyebrow?: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-10 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="mb-3 font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-accent">{eyebrow}</p>}
        <h1 className="font-display text-5xl leading-[.95] tracking-[-0.045em] text-foreground sm:text-6xl">{title}</h1>
      </div>
      {children}
    </div>
  );
}

export function StatPill({ icon: Icon, value, label, tone = 'primary' }: { icon: typeof Flame; value: string | number; label: string; tone?: 'primary' | 'accent' }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={`grid size-8 place-items-center rounded-full ${tone === 'accent' ? 'bg-accent/20 text-accent-foreground' : 'bg-secondary/45 text-primary'}`}><Icon className="size-4" strokeWidth={2} /></span>
      <span><strong className="font-mono text-sm font-medium">{value}</strong> <span className="text-muted-foreground">{label}</span></span>
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <h2 className="mb-4 font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">{children}</h2>;
}

export function ProgressBar({ value, className = '' }: { value: number; className?: string }) {
  const reducedMotion = useReducedMotion();
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className={`h-2 overflow-hidden rounded-full bg-muted ${className}`}
    >
      {/* Framer springs the fill so each completed question lands with a
          little weight instead of sliding linearly; reduced motion jumps. */}
      <motion.div
        className="h-full rounded-full bg-primary"
        initial={false}
        animate={{ width: `${clamped}%` }}
        transition={reducedMotion ? { duration: 0 } : SPRINGS.snappy}
      />
    </div>
  );
}

export function PageFrame({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto max-w-[1180px] px-5 py-8 sm:px-10 sm:py-12 lg:px-14 ${className}`}>{children}</div>;
}
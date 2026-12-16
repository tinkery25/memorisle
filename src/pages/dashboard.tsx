import { ArrowRight, Check, Flame, Gem, Plus, Sparkles } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useClaimDailyQuest, useGetDashboard } from '@/hooks/use-memorisle';
import { AppShell, PageFrame, ProgressBar, SectionLabel } from '@/components/memorisle-shell';
import { ErrorState, LoadingState, errorMessage } from '@/components/states';
import { IslandArchipelago } from '@/components/island-archipelago';
import { DailyGoalOnboarding } from '@/components/daily-goal-onboarding';
import { SessionWelcome } from '@/components/session-welcome';
import { ReviewList } from '@/components/review-list';
import { firstNameFor, greetingFor } from '@/lib/names';
import { useAuth } from '@/lib/auth';
import type { DailyQuest } from '@/lib/types';

const STOP_LABEL: Record<DailyQuest['key'], string> = {
  complete_zone: 'One quiz',
  review_zone: 'One review',
  high_score: 'Score 80%',
};

const NUMBER_WORD = ['No', 'One', 'Two', 'Three'];

function weekdayLetter(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' });
}

export default function Dashboard() {
  const dashboard = useGetDashboard();
  const claimQuest = useClaimDailyQuest();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [claimError, setClaimError] = useState('');
  const [welcomeDone, setWelcomeDone] = useState(false);
  const welcomeKey = `memorisle:welcome:${dashboard.data?.profile.userId ?? 'pending'}`;
  const finishWelcome = useCallback(() => {
    try {
      window.sessionStorage.setItem(welcomeKey, '1');
    } catch {
      // Private mode without storage: dismiss for this mount only.
    }
    setWelcomeDone(true);
  }, [welcomeKey]);
  const openReviews = useCallback(() => {
    finishWelcome();
    navigate('/app/reviews');
  }, [finishWelcome, navigate]);

  if (dashboard.isLoading) return <AppShell><PageFrame><LoadingState /></PageFrame></AppShell>;
  if (dashboard.isError || !dashboard.data) return <AppShell><PageFrame><ErrorState detail={errorMessage(dashboard.error)} onRetry={() => dashboard.refetch()} /></PageFrame></AppShell>;
  const data = dashboard.data;
  const profile = data.profile;
  const minutes = Math.floor(profile.todayStudySeconds / 60);
  const weekday = new Date().toLocaleDateString(undefined, { weekday: 'short' });
  const date = new Date().toLocaleDateString(undefined, { day: '2-digit', month: 'short' });
  const firstName = firstNameFor(profile.displayName);
  const eyebrow = `${weekday} · ${date} · field notes`;
  const claimedQuests = data.dailyQuests.filter((quest) => quest.claimed).length;
  const stopsLeft = data.dailyQuests.filter((quest) => !quest.claimed).length;
  const questsReady = data.dailyQuests.filter((quest) => !quest.claimed && quest.progress >= quest.target).length;
  let welcomed = true;
  try {
    welcomed = window.sessionStorage.getItem(welcomeKey) === '1';
  } catch {
    welcomed = false;
  }
  const showWelcome = !welcomeDone && !welcomed && profile.onboarded && Boolean(profile.displayName);

  const claim = (quest: DailyQuest) => {
    setClaimError('');
    claimQuest.mutate({ questId: quest.id }, {
      onError: (error) => setClaimError(errorMessage(error) || 'That reward could not be claimed.'),
    });
  };

  return <AppShell><PageFrame>
    {showWelcome && <SessionWelcome profile={profile} reviewsDue={data.dueReviews.length} questsReady={questsReady} onReviews={openReviews} onDone={finishWelcome} />}
    {(!profile.onboarded || !profile.displayName) && <DailyGoalOnboarding initialGoal={profile.dailyGoalMinutes} initialReminder={profile.reminderTime} initialName={profile.displayName} emailFallback={user?.email ?? ''} onComplete={finishWelcome} />}

    <div className="fade-up">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="field-label text-accent">{eyebrow}</p>
        <Link
          to="/app/upload"
          data-testid="link-new-island-top"
          className="ml-auto inline-flex shrink-0 items-center gap-1 border border-foreground/70 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.16em] text-foreground transition-colors hover:bg-foreground hover:text-background"
        >
          <Plus className="size-2.5" /> New island
        </Link>
      </div>

      <h1 className="mt-4 font-display text-[46px] leading-[.92] tracking-[-0.03em] text-foreground sm:text-[58px]">
        {stopsLeft === 0 ? <>All three stops<br />are <em className="text-primary">done.</em></> : <>{NUMBER_WORD[stopsLeft] ?? stopsLeft} stops<br />before <em className="text-primary">dusk.</em></>}
      </h1>

      <p className="mt-4 max-w-[38ch] text-sm leading-relaxed text-muted-foreground">
        {firstName ? `${greetingFor()}, ${firstName}.` : 'A good day to learn.'}{' '}
        {minutes > 0 ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} on the map so far today.` : 'Your map is ready when you are.'}
      </p>
    </div>

    <div className="relative mt-8 fade-up fade-up-delay-1">
      <svg viewBox="0 0 320 24" fill="none" preserveAspectRatio="none" aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-6 w-full text-primary/45">
        <path d="M28 12C64 12 76 16 112 16S188 8 226 8s36 4 64 4" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 5" strokeLinecap="round" />
      </svg>
      <ol className="relative grid grid-cols-3 gap-2">
        {data.dailyQuests.map((quest, index) => {
          const complete = quest.progress >= quest.target;
          const state = quest.claimed ? 'done' : complete ? 'ready' : 'todo';
          return (
            <li key={quest.id} className="flex flex-col items-center text-center">
              <span
                className={`grid size-6 place-items-center rounded-full border font-mono text-[9px] ${state === 'done' ? 'border-primary bg-primary text-primary-foreground' : state === 'ready' ? 'border-accent bg-background text-accent' : 'border-primary/70 bg-background text-primary'}`}
              >
                {state === 'done' ? <Check className="size-3" strokeWidth={3} /> : index + 1}
              </span>
              <span className="mt-2 font-mono text-[7.5px] uppercase tracking-[0.14em] text-muted-foreground">Stop {index + 1}</span>
              <span className="mt-0.5 text-[11px] font-medium leading-tight text-foreground">{STOP_LABEL[quest.key] ?? quest.title}</span>
            </li>
          );
        })}
      </ol>
    </div>

    <section className="mt-6 fade-up fade-up-delay-1" aria-labelledby="daily-quests-heading">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id="daily-quests-heading" className="font-display text-[27px] leading-none tracking-[-0.02em]">Today's loop</h2>
        <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-accent">{stopsLeft === 0 ? 'Complete' : `${stopsLeft} left`}</span>
      </div>
      {claimError && <p role="alert" className="mb-3 break-words rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-xs text-destructive">{claimError}</p>}
      <div className="paper-slip">
        {data.dailyQuests.map((quest) => {
          const complete = quest.progress >= quest.target;
          const pct = Math.min(100, Math.max(0, (quest.progress / Math.max(1, quest.target)) * 100));
          return (
            <div key={quest.id} data-testid={`card-quest-${quest.key}`} className="flex items-start gap-3 border-t border-border/70 px-4 py-3.5 first:border-t-0">
              <span className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-[4px] border ${quest.claimed ? 'border-primary bg-primary text-primary-foreground' : complete ? 'border-primary text-primary' : 'border-muted-foreground/45'}`}>
                {quest.claimed ? <Check className="size-2.5" strokeWidth={3.5} /> : complete ? <span className="size-1.5 rounded-full bg-primary" /> : null}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium leading-tight">{quest.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{quest.description}</p>
                {quest.progress > 0 && !complete && (
                  <div className="mt-2 h-px w-full bg-border">
                    <div className="h-px bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
                  </div>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-mono text-[9px] text-accent">+{quest.rewardGems}</span>
                {complete && !quest.claimed && (
                  <button
                    type="button"
                    onClick={() => claim(quest)}
                    disabled={claimQuest.isPending}
                    data-testid={`button-claim-quest-${quest.key}`}
                    data-busy={claimQuest.isPending}
                    aria-busy={claimQuest.isPending}
                    className="btn-forge rounded-full border border-primary px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-primary disabled:opacity-50"
                  >
                    {claimQuest.isPending ? 'Claiming' : 'Claim'}
                  </button>
                )}
                {quest.claimed && <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">Claimed</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>

    <div className="mt-6 fade-up fade-up-delay-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y border-border/80 py-3 font-mono text-[9px] uppercase tracking-[0.13em] text-muted-foreground">
        <span className="text-foreground">{minutes}/{profile.dailyGoalMinutes} min</span>
        <span className="inline-flex items-center gap-1"><Flame className="size-3 text-accent" />{profile.currentStreak} day{profile.currentStreak === 1 ? '' : 's'}</span>
        <span>Lv {profile.level} · {profile.xp} xp</span>
        <span className="inline-flex items-center gap-1"><Gem className="size-3 text-primary" />{profile.gems}</span>
        {profile.streakFreezesAvailable > 0 && <span>{profile.streakFreezesAvailable} freeze{profile.streakFreezesAvailable === 1 ? '' : 's'}</span>}
      </div>
      <div className="mt-3 grid grid-cols-7 gap-2" aria-label="Last seven study days">
        {data.streakWeek.map((day) => (
          <div key={day.date} className="flex flex-col items-center gap-1.5">
            <span
              title={`${day.date}${day.studied ? (day.frozen ? ' · covered by a freeze' : ' · studied') : ''}`}
              className={`h-1.5 w-full rounded-[1px] ${day.studied ? (day.frozen ? 'bg-primary/35' : 'bg-primary') : day.today ? 'bg-accent' : 'bg-border'}`}
            />
            <span className={`font-mono text-[8px] uppercase ${day.today ? 'text-foreground' : 'text-muted-foreground'}`}>{weekdayLetter(day.date)}</span>
          </div>
        ))}
      </div>
      <ProgressBar value={data.studyGoalProgress} className="mt-3 h-px rounded-none" />
    </div>

    <section className="mt-10 fade-up fade-up-delay-2">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <SectionLabel>Your archipelago</SectionLabel>
          <p className="-mt-2 mb-4 max-w-[46ch] text-sm leading-relaxed text-muted-foreground">
            {data.islands.length === 0
              ? 'Every map starts with one small island.'
              : `${data.islands.length} ${data.islands.length === 1 ? 'island' : 'islands'} floating in your sky. Pick up where you left off.`}
          </p>
        </div>
        <Link to="/app/upload" data-testid="link-add-island-inline" className="mb-4 flex shrink-0 items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-primary">Add notes <Plus className="size-3" /></Link>
      </div>
      <IslandArchipelago islands={data.islands} />
    </section>

    <div className="mt-10 grid gap-8 lg:grid-cols-2 fade-up fade-up-delay-3">
      <section id="due-reviews" className="scroll-mt-24">
        <div className="mb-4 flex items-center justify-between gap-4">
          <SectionLabel>Next on your map</SectionLabel>
          {data.dueReviews.length > 0 && (
            <Link
              to="/app/reviews"
              data-testid="link-all-reviews"
              className="-mt-4 inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-primary"
            >
              See all {data.dueReviews.length} <ArrowRight className="size-3" />
            </Link>
          )}
        </div>
        {data.dueReviews.length === 0 ? (
          <div className="paper-slip py-7 text-center">
            <Sparkles className="mx-auto mb-3 size-5 text-secondary-foreground" />
            <p className="text-sm font-medium">Clear water ahead.</p>
            <p className="mt-1 text-xs text-muted-foreground">No reviews are waiting right now.</p>
          </div>
        ) : (
          <ReviewList reviews={data.dueReviews} limit={4} />
        )}
      </section>

      <section>
        <SectionLabel>Recent activity</SectionLabel>
        {data.recentActivity.length === 0 ? (
          <div className="paper-slip px-4 py-5 text-sm text-muted-foreground">
            Your first quiz will leave a trail here.
          </div>
        ) : (
          <div className="paper-slip">
            {data.recentActivity.slice(0, 4).map((item) => <div key={item.id} data-testid={`activity-${item.id}`} className="flex gap-3 border-t border-border/70 px-4 py-3 first:border-t-0"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" /><div><p className="text-[13px]">{item.label}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{item.detail}</p></div></div>)}
          </div>
        )}
      </section>
    </div>
  </PageFrame></AppShell>;
}

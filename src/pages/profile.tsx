import { Award, BellRing, CalendarDays, Check, Flame, Gem, LogOut, Snowflake, Target, Trash2, Trophy, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGetProfile, usePurchaseStreakFreeze, useRefillEnergyWithGems, useUpdateProfile } from '@/hooks/use-memorisle';
import { ForgeActionButton, useForgePhase } from '@/components/forge-action-button';
import { AppShell, PageFrame, ProgressBar, SectionLabel, Topline } from '@/components/memorisle-shell';
import { ErrorState, LoadingState, errorMessage } from '@/components/states';
import { cleanDisplayName, firstNameFor, greetingFor, initialsFor } from '@/lib/names';
import { ENERGY_REFILL_COST, energyRefillState } from '@/lib/energy';
import { useAuth } from '@/lib/auth';

function localKey(date: Date, timeZone: string) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function StudyHeatmap({ points = [], timezone }: { points?: { date: string; value: number }[]; timezone: string }) {
  const values = new Map(points.map((point) => [point.date, point.value]));
  const days = Array.from({ length: 365 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - (364 - index));
    const key = localKey(date, timezone);
    return { key, value: values.get(key) ?? 0 };
  });
  return <div className="rounded-[12px] border border-border/80 bg-card p-5"><div className="mb-4 flex items-center justify-between"><div><p className="text-sm font-semibold">Study rhythm</p><p className="mt-1 text-xs text-muted-foreground">A 365-day view of your sessions.</p></div><CalendarDays className="size-5 text-primary" /></div><div className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-1">{days.map((day) => <span key={day.key} title={`${day.key}: ${day.value} min`} className={`size-3 rounded-[3px] ${day.value >= 30 ? 'bg-primary' : day.value >= 15 ? 'bg-primary/65' : day.value > 0 ? 'bg-primary/30' : 'bg-muted'}`} />)}</div><div className="mt-3 flex items-center justify-end gap-2 text-[10px] text-muted-foreground"><span>Less</span><span className="size-2.5 rounded-[3px] bg-muted" /><span className="size-2.5 rounded-[3px] bg-primary/30" /><span className="size-2.5 rounded-[3px] bg-primary/65" /><span className="size-2.5 rounded-[3px] bg-primary" /><span>More</span></div></div>;
}

export default function ProfilePage() {
  const profile = useGetProfile();
  const updateProfile = useUpdateProfile();
  const buyFreeze = usePurchaseStreakFreeze();
  const refillWithGems = useRefillEnergyWithGems();
  const { enabled, signOut, deleteAccount, user } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [reminder, setReminder] = useState('');
  const [notifications, setNotifications] = useState(false);
  const [rhythmReady, setRhythmReady] = useState(false);
  const [rhythmError, setRhythmError] = useState('');
  const [rhythmSaved, setRhythmSaved] = useState(false);
  const [energyError, setEnergyError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const rhythmForge = useForgePhase(900);
  const freezeForge = useForgePhase(900);
  const refillForge = useForgePhase(900);
  const deleteForge = useForgePhase(900);

  useEffect(() => {
    if (profile.data && !rhythmReady) {
      setName(profile.data.displayName ?? '');
      setGoal(String(profile.data.dailyGoalMinutes));
      setReminder(profile.data.reminderTime);
      setNotifications(profile.data.notificationsEnabled);
      setRhythmReady(true);
    }
  }, [profile.data, rhythmReady]);

  if (profile.isLoading) return <AppShell><PageFrame><LoadingState label="Loading your progress." /></PageFrame></AppShell>;
  if (profile.isError || !profile.data) return <AppShell><PageFrame><ErrorState detail={errorMessage(profile.error)} onRetry={() => profile.refetch()} /></PageFrame></AppShell>;
  const data = profile.data;
  const initials = initialsFor(data.displayName || user?.email || '');
  const energyCost = data.energyRefillCost ?? ENERGY_REFILL_COST;
  const refillState = energyRefillState({
    energy: data.energy,
    gems: data.gems,
    usedToday: Boolean(data.energyRefillUsedToday),
    cost: energyCost,
  });

  const saveRhythm = () => {
    const value = Number(goal);
    if (!cleanDisplayName(name)) {
      setRhythmError('Tell us what to call you.');
      return;
    }
    if (!Number.isInteger(value) || value < 5 || value > 180) {
      setRhythmError('Choose a daily goal between 5 and 180 minutes.');
      return;
    }
    setRhythmError('');
    setRhythmSaved(false);
    rhythmForge.begin();
    updateProfile.mutate({
      data: {
        displayName: cleanDisplayName(name),
        dailyGoalMinutes: value,
        reminderTime: reminder,
        notificationsEnabled: notifications,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    }, {
      onSuccess: () => {
        setRhythmSaved(true);
        rhythmForge.succeed();
      },
      onError: (error) => {
        rhythmForge.fail();
        setRhythmError(errorMessage(error) || 'Could not save your rhythm.');
      },
    });
  };

  const purchaseFreeze = () => {
    setRhythmError('');
    setRhythmSaved(false);
    freezeForge.begin();
    buyFreeze.mutate(undefined, {
      onSuccess: () => freezeForge.succeed(),
      onError: (error) => {
        freezeForge.fail();
        setRhythmError(errorMessage(error) || 'Could not buy a streak freeze.');
      },
    });
  };

  const refillEnergy = () => {
    setEnergyError('');
    refillForge.begin();
    refillWithGems.mutate(undefined, {
      onSuccess: () => refillForge.succeed(),
      onError: (error) => {
        refillForge.fail();
        setEnergyError(errorMessage(error) || 'Could not refill your energy.');
      },
    });
  };

  const removeAccount = async () => {
    deleteForge.begin();
    setDeleteError('');
    try {
      await deleteAccount();
      navigate('/login', { replace: true });
    } catch (error) {
      deleteForge.fail();
      setDeleteError(errorMessage(error) || 'Could not delete your account. Try again.');
    }
  };

  return <AppShell><PageFrame>
    <Topline eyebrow={data.displayName ? `${greetingFor()}, ${firstNameFor(data.displayName)}` : 'Your study profile'} title={<>Keep the<br /><em className="text-primary">long view.</em></>}>
      <div className="hidden items-center gap-3 sm:flex">
        <div className="flex items-center gap-3">
          <div aria-hidden className="grid size-16 place-items-center rounded-[22px] bg-primary text-lg font-semibold text-primary-foreground">
            {initials || <UserRound className="size-7" />}
          </div>
          <div className="hidden sm:block">
            <p className="text-sm font-semibold">{data.displayName ?? 'Set your name'}</p>
            <p className="text-xs text-muted-foreground">Level {data.level} explorer</p>
          </div>
        </div>
        {enabled && <button type="button" onClick={() => void signOut()} className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground" data-testid="button-sign-out"><LogOut className="size-3.5" /> Sign out</button>}
      </div>
    </Topline>

    <div className="mb-10 grid grid-cols-3 gap-2 sm:mb-12 sm:gap-4">
      <div className="rounded-[12px] border border-border bg-secondary/40 p-3 sm:p-5"><Flame className="mb-4 size-4 text-accent sm:mb-8 sm:size-5" /><p className="font-display text-4xl leading-none sm:text-5xl">{data.currentStreak}</p><p className="mt-2 text-[10px] leading-tight text-muted-foreground sm:text-sm">day current streak</p></div>
      <div className="rounded-[12px] border border-border bg-card p-3 sm:p-5"><Trophy className="mb-4 size-4 text-primary sm:mb-8 sm:size-5" /><p className="font-display text-4xl leading-none sm:text-5xl">{data.longestStreak}</p><p className="mt-2 text-[10px] leading-tight text-muted-foreground sm:text-sm">day longest streak</p></div>
      <div className="rounded-[12px] border border-border bg-card p-3 sm:p-5"><Gem className="mb-4 size-4 text-primary sm:mb-8 sm:size-5" /><p className="font-display text-4xl leading-none text-primary sm:text-5xl">{data.gems}</p><p className="mt-2 text-[10px] leading-tight text-muted-foreground sm:text-sm">gems collected</p></div>
    </div>

    <div className="mb-12"><SectionLabel>Consistency</SectionLabel><StudyHeatmap points={data.studyHeatmap} timezone={data.timezone} /></div>

    <div className="grid gap-12 lg:grid-cols-[1fr_1fr]">
      <section>
        <SectionLabel>Study rhythm</SectionLabel>
        <div className="rounded-[12px] border border-border/80 bg-card p-6">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div><p className="font-semibold">{data.dailyGoalMinutes} minutes a day</p><p className="mt-1 text-xs text-muted-foreground">Small, consistent steps make the map.</p></div>
            <Target className="size-5 shrink-0 text-primary" />
          </div>
          <ProgressBar value={Math.min(100, (data.todayStudySeconds / 60 / data.dailyGoalMinutes) * 100)} />
          <p className="mt-3 text-xs text-muted-foreground">{Math.floor(data.todayStudySeconds / 60)} minutes completed today</p>

          <label className="mt-6 block">
            <span className="mb-2 block text-xs font-semibold text-muted-foreground">What we call you</span>
            <div className="flex items-center gap-3">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                {initials || <UserRound className="size-4" />}
              </span>
              <input type="text" value={name} maxLength={40} autoComplete="given-name" onChange={(event) => { setName(event.target.value); setRhythmSaved(false); }} data-testid="input-display-name" className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
            </div>
          </label>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-2 block text-xs font-semibold text-muted-foreground">Daily goal (minutes)</span>
              <input type="number" min="5" max="180" value={goal} onChange={(event) => { setGoal(event.target.value); setRhythmSaved(false); }} data-testid="input-daily-goal" className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
            </label>
            <label className="block">
              <span className="mb-2 block text-xs font-semibold text-muted-foreground">Daily reminder</span>
              <input type="time" value={reminder} onChange={(event) => { setReminder(event.target.value); setRhythmSaved(false); }} data-testid="input-reminder-time" className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" />
            </label>
          </div>

          <label className="mt-4 flex items-start gap-3 rounded-2xl border border-border/70 bg-background p-4">
            <input type="checkbox" checked={notifications} onChange={(event) => { setNotifications(event.target.checked); setRhythmSaved(false); }} data-testid="toggle-notifications" className="mt-0.5 size-4 accent-primary" />
            <span className="text-xs leading-relaxed text-muted-foreground">
              <span className="block font-semibold text-foreground"><BellRing className="mr-1 inline size-3.5" />Reminder cue</span>
              Save your preferred time now. Push notifications arrive in the next release; your choice is stored with your profile.
            </span>
          </label>

          <p className="mt-3 text-[11px] text-muted-foreground">Times use <span className="font-mono">{data.timezone}</span>.</p>

          {rhythmError && <p role="alert" className="mt-3 break-words text-xs text-destructive">{rhythmError}</p>}
          {rhythmSaved && <p role="status" className="mt-3 text-xs text-primary">Rhythm saved.</p>}

          <ForgeActionButton type="button" phase={rhythmForge.phase} onClick={saveRhythm} testId="button-save-goal" tone="primary" size="sm" fullWidth={false} className="mt-5" workingLabel="Saving" doneLabel="Rhythm saved" idle="Save rhythm" />
        </div>
      </section>

      <section>
        <SectionLabel>Milestones</SectionLabel>
        <div className="space-y-3">
          <div className="flex items-center gap-4 rounded-2xl border border-border/70 bg-card p-4"><span className="grid size-10 place-items-center rounded-xl bg-secondary/45 text-primary"><Award className="size-5" /></span><div><p className="text-sm font-semibold">Level {data.level} explorer</p><p className="text-xs text-muted-foreground">{data.xp} XP on the trail</p></div><Check className="ml-auto size-4 text-primary" /></div>
          <div className="rounded-2xl border border-border/70 bg-card p-4">
            <div className="flex items-start gap-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent-foreground"><Flame className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-semibold">Study energy</p>
                  <span className="font-mono text-[10px] text-muted-foreground">{data.energy}/5</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">One point returns every 6 hours. Reviews never use energy.</p>
                <ProgressBar value={(data.energy / 5) * 100} className="mt-3 h-1.5" />
                {refillState.state === 'used-today' && (
                  <p className="mt-3 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">Refilled today · back tomorrow</p>
                )}
                {(refillState.state === 'available' || refillState.state === 'insufficient') && (
                  <ForgeActionButton
                    type="button"
                    phase={refillForge.phase}
                    onClick={refillEnergy}
                    disabled={refillState.state === 'insufficient'}
                    testId="button-refill-energy"
                    tone="outline"
                    size="sm"
                    fullWidth={false}
                    className="mt-3"
                    workingLabel="Refilling"
                    doneLabel="Energy full"
                    idle={refillState.state === 'available'
                      ? `Refill to full · ${energyCost} gems`
                      : `Need ${refillState.missing} more gems`}
                  />
                )}
                {energyError && <p role="alert" className="mt-3 break-words text-xs text-destructive">{energyError}</p>}
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-border/70 bg-card p-4">
            <div className="flex items-start gap-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent-foreground"><Snowflake className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">Streak freeze</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{data.streakFreezesAvailable} in your pack · one is spent automatically when you miss a single day.</p>
                <ForgeActionButton
                  type="button"
                  phase={freezeForge.phase}
                  onClick={purchaseFreeze}
                  disabled={data.streakFreezesAvailable >= 2 || data.gems < 50}
                  testId="button-buy-streak-freeze"
                  tone="outline"
                  size="sm"
                  fullWidth={false}
                  className="mt-3"
                  workingLabel="Buying"
                  doneLabel="Freeze added"
                  idle={data.streakFreezesAvailable >= 2 ? 'Pack full (2)' : 'Buy a freeze · 50 gems'}
                />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4 rounded-2xl border border-border/70 bg-card p-4"><span className="grid size-10 place-items-center rounded-xl bg-secondary/45 text-primary"><CalendarDays className="size-5" /></span><div><p className="text-sm font-semibold">Reminder set for {data.reminderTime}</p><p className="text-xs text-muted-foreground">{data.notificationsEnabled ? 'Reminder preference is on.' : 'Reminder preference is off.'}</p></div></div>
        </div>
      </section>
    </div>

    <section className="mt-12">
      <SectionLabel>Account</SectionLabel>
      <div className="rounded-[12px] border border-destructive/25 bg-destructive/5 p-6">
        <div className="flex items-start gap-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-destructive/10 text-destructive"><Trash2 className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Delete account</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Removes your islands, quizzes, attempts, gems and uploaded documents. This cannot be undone.</p>
            {!confirmingDelete ? <button type="button" onClick={() => setConfirmingDelete(true)} data-testid="button-delete-account" className="mt-4 inline-flex items-center gap-2 rounded-full border border-destructive/40 px-4 py-2 text-xs font-semibold text-destructive hover:bg-destructive/10">Delete my account</button> : <div className="mt-4 space-y-3"><label htmlFor="confirm-delete" className="block text-xs text-muted-foreground">Type <strong className="font-mono text-foreground">DELETE</strong> to confirm.</label><input id="confirm-delete" value={confirmText} onChange={(event) => setConfirmText(event.target.value)} autoComplete="off" data-testid="input-delete-confirm" className="w-full max-w-xs rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-destructive" />{deleteError && <p className="max-w-md break-words text-xs text-destructive" data-testid="text-delete-error">{deleteError}</p>}<div className="flex flex-wrap gap-2"><ForgeActionButton type="button" phase={deleteForge.phase} onClick={() => void removeAccount()} disabled={confirmText !== 'DELETE'} testId="button-confirm-delete" tone="danger" size="sm" fullWidth={false} workingLabel="Deleting" doneLabel="Account removed" idle="Delete permanently" /><button type="button" onClick={() => { setConfirmingDelete(false); setConfirmText(''); setDeleteError(''); }} data-testid="button-cancel-delete" className="rounded-full px-4 py-2 text-xs font-semibold text-muted-foreground">Cancel</button></div></div>}
          </div>
        </div>
      </div>
    </section>
  </PageFrame></AppShell>;
}

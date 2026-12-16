import { ArrowLeft, ArrowRight, Compass, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useGetIsland } from '@/hooks/use-memorisle';
import { AppShell, PageFrame, SectionLabel } from '@/components/memorisle-shell';
import { ErrorState, LoadingState, errorMessage } from '@/components/states';
import { IslandScene, StarRow } from '@/components/island-art';
import { ZoneTrail } from '@/components/zone-trail';
import { isIslandTheme, starsForProgress, themeForKey, themePalette } from '@/lib/island-theme';
import type { PandaCrossing } from '@/lib/types';

function takeStoredCrossing(islandId: string): PandaCrossing | null {
  try {
    const key = `memorisle:panda-crossing:${islandId}`;
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    window.sessionStorage.removeItem(key);
    const parsed = JSON.parse(raw) as Partial<PandaCrossing> | null;
    if (typeof parsed?.fromId === 'string' && typeof parsed?.toId === 'string') {
      return { fromId: parsed.fromId, toId: parsed.toId };
    }
  } catch {
    // Corrupt or unavailable storage: fall back to router state only.
  }
  return null;
}

function clearStoredCrossing(islandId: string) {
  try {
    window.sessionStorage.removeItem(`memorisle:panda-crossing:${islandId}`);
  } catch {
    // Private mode: nothing to clear.
  }
}

export default function IslandDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const island = useGetIsland(id);
  const clearedCrossing = useRef(false);
  const [crossing] = useState<PandaCrossing | null>(() => {
    const state = location.state as { pandaCrossing?: PandaCrossing } | null;
    if (state?.pandaCrossing) {
      // The router state is enough for this visit; drop the session fallback
      // so the walk does not replay the next time the island is opened.
      clearStoredCrossing(id);
      return state.pandaCrossing;
    }
    return takeStoredCrossing(id);
  });

  // Clear the one-shot router state from the history entry WITHOUT navigating.
  // A navigate(..., { replace: true, state: null }) here re-rendered the route
  // through AnimatePresence, remounting this page a beat after it opened: the
  // fresh mount had no crossing and the panda appeared already resting on the
  // next zone instead of walking there.
  useEffect(() => {
    if (clearedCrossing.current) return;
    clearedCrossing.current = true;
    if (!crossing) return;
    try {
      const historyState = window.history.state;
      if (historyState && typeof historyState === 'object' && 'usr' in historyState) {
        window.history.replaceState({ ...historyState, usr: null }, '');
      }
    } catch {
      // History is unavailable (rare embedded webviews): the in-memory
      // crossing still drives the walk for this visit.
    }
  }, [crossing]);

  const requestedTheme = searchParams.get('theme');
  const storedTheme = typeof window !== 'undefined' ? window.sessionStorage.getItem(`memorisle:island-theme:${id}`) : null;
  const theme = isIslandTheme(requestedTheme)
    ? requestedTheme
    : isIslandTheme(storedTheme)
      ? storedTheme
      : themeForKey(`${id}:${island.data?.title ?? ''}`);

  useEffect(() => {
    if (id) window.sessionStorage.setItem(`memorisle:island-theme:${id}`, theme);
  }, [id, theme]);

  if (island.isLoading) return <AppShell><PageFrame><LoadingState label="Charting your island…" /></PageFrame></AppShell>;
  if (island.isError || !island.data) return <AppShell><PageFrame><ErrorState detail={errorMessage(island.error)} onRetry={() => island.refetch()} /></PageFrame></AppShell>;
  const data = island.data;
  const palette = themePalette(theme);
  const stars = starsForProgress(data.masteredZones, data.totalZones);

  return <AppShell><PageFrame>
    <section className="fade-up relative mb-10 overflow-hidden rounded-[2.5rem] border border-border/60 bg-card">
      <div className="grid lg:grid-cols-[1.04fr_.96fr]">
        <div className="relative z-10 flex flex-col justify-between p-6 sm:p-10">
          <div>
            <Link to="/app" data-testid="link-back-overview" className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground">
              <ArrowLeft className="size-4" /> Overview
            </Link>
            <div className="mt-9 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
                <Compass className="size-3" /> Study island
              </span>
              <span className="rounded-full bg-muted px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {data.fileType}
              </span>
              <span className="rounded-full bg-secondary/45 px-3 py-1 text-[10px] font-semibold text-secondary-foreground">
                {palette.label}
              </span>
            </div>
            <h1 className="mt-5 max-w-2xl font-display text-5xl leading-[.94] tracking-[-0.05em] sm:text-6xl">{data.title}</h1>
            <p className="mt-5 max-w-lg text-sm leading-relaxed text-muted-foreground">
              {data.totalZones
                ? `A trail of ${data.totalZones} zones, shaped from the notes you brought with you.`
                : 'Your notes are ready to become a trail.'}
            </p>
          </div>

          <div className="mt-9 max-w-md">
            <div className="flex items-end justify-between gap-4">
              <div className="flex items-end gap-2">
                <span className="font-display text-4xl leading-none">{Math.round(data.progressPercentage)}%</span>
                <span className="pb-1 text-sm text-muted-foreground">explored</span>
              </div>
              <StarRow value={stars} size={19} />
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out" style={{ width: `${Math.min(100, Math.max(0, data.progressPercentage))}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {data.masteredZones} of {data.totalZones} zones feel familiar
            </p>
            {data.totalZones === 0 && (
              <Link to={`/app/review/${data.id}`} className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">
                Shape the first zones <ArrowRight className="size-4" />
              </Link>
            )}
          </div>
        </div>

        <div className="relative min-h-[290px] lg:min-h-[460px]">
          <IslandScene theme={theme} stars={stars} fit="slice" className="absolute inset-0 h-full w-full" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-card/60 to-transparent lg:hidden" aria-hidden />
          <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-28 bg-gradient-to-r from-card to-transparent lg:block" aria-hidden />
        </div>
      </div>
    </section>

    <section className="fade-up fade-up-delay-1">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <SectionLabel>Your zone trail</SectionLabel>
          <p className="-mt-2 text-sm text-muted-foreground">
            {data.totalZones > 0 ? 'Follow the dotted path. Each stop is one focused recall session.' : 'No stops yet — approve your notes to chart them.'}
          </p>
        </div>
        {data.totalZones > 0 && (
          <span className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[11px] text-muted-foreground">
            <Sparkles className="size-3.5 text-primary" /> {data.masteredZones} mastered
          </span>
        )}
      </div>
      <ZoneTrail zones={data.zones} theme={theme} crossing={crossing} />
    </section>
  </PageFrame></AppShell>;
}

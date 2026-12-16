import { ArrowRight, CalendarClock, Plus, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Island } from '@/lib/types';
import { starsForProgress, themeForIndex } from '@/lib/island-theme';
import { IslandScene, RopeBridge, StarRow } from '@/components/island-art';
import { ProgressBar } from '@/components/memorisle-shell';

const FILE_LABEL: Record<Island['fileType'], string> = {
  pdf: 'PDF notes',
  image: 'Page scan',
  handwritten: 'Handwritten',
};

function dueLabel(value?: string | null) {
  if (!value) return 'No review scheduled';
  const date = new Date(value);
  const today = new Date();
  const diff = Math.round((date.setHours(0, 0, 0, 0) - today.setHours(0, 0, 0, 0)) / 86_400_000);
  if (diff <= 0) return 'Review waiting';
  if (diff === 1) return 'Review tomorrow';
  return `Review ${new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

function IslandEntry({ island, index }: { island: Island; index: number }) {
  const theme = themeForIndex(index);
  const stars = starsForProgress(island.masteredZones, island.totalZones);
  const isNew = island.masteredZones === 0;

  return (
    <Link
      to={`/app/islands/${island.id}?theme=${theme}`}
      data-testid={`card-island-${island.id}`}
      aria-label={`Open ${island.title}, ${island.masteredZones} of ${island.totalZones} zones mastered`}
      className="group block rounded-[14px] outline-none focus-visible:ring-4 focus-visible:ring-primary/25"
    >
      <div className="relative overflow-hidden rounded-[14px] border border-border bg-card transition-transform duration-300 group-hover:-translate-y-0.5">
        <IslandScene
          theme={theme}
          stars={0}
          showStars={false}
          fit="slice"
          className="h-[230px] w-full transition-transform duration-500 group-hover:scale-[1.015] sm:h-[260px]"
        />

        <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
          <span className="rounded-[3px] bg-card/85 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.14em] text-foreground/70">
            {FILE_LABEL[island.fileType] ?? 'Notes'}
          </span>
          {isNew && (
            <span className="inline-flex items-center gap-1 rounded-[3px] bg-primary px-2 py-1 font-mono text-[8px] uppercase tracking-[0.12em] text-primary-foreground">
              <Sparkles className="size-2.5" /> New
            </span>
          )}
        </div>

        {island.nextReviewDue && (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-[3px] bg-accent px-2 py-1 font-mono text-[8px] uppercase tracking-[0.12em] text-accent-foreground">
            <CalendarClock className="size-2.5" /> Review due
          </span>
        )}

        <div className="relative z-10 -mt-9 px-3 pb-3 sm:px-5 sm:pb-5">
          <div className="rounded-[10px] border border-border bg-card p-4 sm:p-5">
            <div className="mb-2 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate text-lg font-semibold tracking-tight">{island.title}</h3>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {island.masteredZones} of {island.totalZones} zones · {dueLabel(island.nextReviewDue)}
                </p>
              </div>
              <span className="shrink-0 font-mono text-sm text-primary">{Math.round(island.progressPercentage)}%</span>
            </div>
            <ProgressBar value={island.progressPercentage} className="h-1.5" />
            <div className="mt-3 flex items-center justify-between gap-3">
              <StarRow value={stars} size={14} />
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                Open island <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}

export function IslandArchipelago({ islands }: { islands: Island[] }) {
  if (islands.length === 0) {
    return (
      <div className="rounded-[14px] border border-dashed border-border bg-card/60 px-6 py-12 text-center">
        <div className="mx-auto mb-4 grid size-12 place-items-center rounded-[10px] bg-secondary/45 text-primary">
          <Sparkles className="size-5" />
        </div>
        <p className="text-lg font-semibold tracking-tight">Your sky is still empty.</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          Upload a chapter, lecture, or handwritten page. It becomes the first island on your map.
        </p>
        <Link
          to="/app/upload"
          className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
        >
          <Plus className="size-4" /> Chart your first island
        </Link>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-[14px] border border-border bg-[#eef0e2] p-3 sm:p-7">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <span className="cloud-drift absolute left-[6%] top-10 h-10 w-28 rounded-full bg-card/70 blur-[2px]" />
        <span className="cloud-drift cloud-drift-slow absolute right-[8%] top-24 h-8 w-20 rounded-full bg-card/60 blur-[2px]" />
        <span className="cloud-drift absolute bottom-24 left-[12%] h-7 w-16 rounded-full bg-card/50 blur-[2px]" />
      </div>

      <div className="relative mx-auto flex max-w-3xl flex-col">
        {islands.map((island, index) => (
          <div key={island.id}>
            <div
              className={`${
                islands.length > 1
                  ? index % 2 === 0
                    ? 'sm:pr-[9%]'
                    : 'sm:pl-[9%]'
                  : ''
              }`}
            >
              <IslandEntry island={island} index={index} />
            </div>
            {index < islands.length - 1 && (
              <div
                className={`pointer-events-none -my-3 flex ${
                  index % 2 === 0 ? 'sm:justify-end sm:pr-[22%]' : 'sm:justify-start sm:pl-[22%]'
                } justify-center`}
                aria-hidden
              >
                <RopeBridge className="h-24 w-20 opacity-95" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

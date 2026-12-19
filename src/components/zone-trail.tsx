import { useEffect, useRef, useState } from 'react';
import { Check, LockKeyhole, Play, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { PandaCrossing, Zone } from '@/lib/types';
import type { IslandTheme } from '@/lib/island-theme';
import { starsForMastery, themePalette } from '@/lib/island-theme';
import { StarRow } from '@/components/island-art';
import { ProgressBar } from '@/components/memorisle-shell';
import { RedPanda } from '@/components/red-panda';
import { ZoneWalker, WALKER_SAFETY_MS, sampleTrailSegment, type WalkPoint } from '@/components/zone-walker';

type Point = { x: number; y: number };

const STATUS_LABEL: Record<Zone['status'], string> = {
  locked: 'Locked',
  available: 'Ready to explore',
  in_progress: 'In progress',
  mastered: 'Mastered',
  review_due: 'Review due',
};

function trailPoints(count: number, perRow: number): Point[] {
  const rows = Math.ceil(count / perRow);
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / perRow);
    const indexInRow = index % perRow;
    const columns = Math.min(perRow, count - row * perRow);
    const direction = row % 2 === 0 ? indexInRow : columns - 1 - indexInRow;
    const spread = perRow === 1 ? 0 : 70 / (perRow - 1);
    const x = 50 + (direction - (columns - 1) / 2) * spread;
    const y = rows === 1 ? 50 : 20 + (row * 60) / (rows - 1);
    return { x, y };
  });
}

function trailPath(points: Point[]) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    const mid = (from.x + to.x) / 2;
    path += ` C ${mid} ${from.y}, ${mid} ${to.y}, ${to.x} ${to.y}`;
  }
  return path;
}

function ZoneBadge({
  zone,
  index,
  size = 'board',
}: {
  zone: Zone;
  index: number;
  size?: 'board' | 'stack';
}) {
  const locked = zone.status === 'locked';
  const reviewDue = Boolean(zone.reviewDue) || zone.status === 'review_due';
  const mastered = zone.status === 'mastered' || zone.status === 'review_due';
  const current = !locked && !mastered;
  const sizeClass = size === 'board' ? 'size-[68px] text-lg' : 'size-14 text-sm';
  const tone = locked
    ? 'border-border bg-muted text-muted-foreground/70 shadow-[0_5px_0_rgba(35,65,78,0.06)]'
    : mastered
      ? 'border-secondary bg-secondary text-secondary-foreground shadow-[0_6px_0_#d9b45f]'
      : 'border-primary bg-card text-primary shadow-[0_6px_0_rgba(67,111,116,0.22)] group-hover:-translate-y-0.5 group-hover:shadow-[0_8px_0_rgba(67,111,116,0.22)]';

  return (
    <span
      className={`relative grid shrink-0 place-items-center rounded-full border-[3px] font-mono transition-all duration-200 ${sizeClass} ${tone}`}
    >
      {current && <span className="node-pulse absolute -inset-1 rounded-full border-2 border-primary/35" aria-hidden />}
      {mastered ? (
        <Check className={size === 'board' ? 'size-7' : 'size-5'} strokeWidth={2.8} />
      ) : locked ? (
        <LockKeyhole className={size === 'board' ? 'size-6' : 'size-4'} strokeWidth={2.2} />
      ) : (
        <span>{String(index + 1).padStart(2, '0')}</span>
      )}
      {reviewDue && (
        <span className="absolute -right-0.5 -top-0.5 size-3.5 rounded-full border-2 border-card bg-accent" aria-hidden />
      )}
    </span>
  );
}

function zoneAria(zone: Zone, index: number) {
  const mastery = Math.round(zone.masteryScore);
  if (zone.status === 'locked') {
    return `Zone ${index + 1}, ${zone.title}, locked. Reach ${zone.unlockThreshold ?? 0} percent in the previous zone.`;
  }
  if (zone.reviewDue || zone.status === 'review_due') {
    return `Zone ${index + 1}, ${zone.title}, review due, ${mastery} percent familiar. Review this zone.`;
  }
  return `Zone ${index + 1}, ${zone.title}, ${STATUS_LABEL[zone.status]}, ${mastery} percent familiar. ${
    zone.status === 'mastered' ? 'Review this zone' : 'Start quiz'
  }.`;
}

function BoardStop({
  zone,
  index,
  point,
  palette,
  active,
}: {
  zone: Zone;
  index: number;
  point: Point;
  palette: ReturnType<typeof themePalette>;
  active: boolean;
}) {
  const stars = starsForMastery(zone.masteryScore);
  const locked = zone.status === 'locked';

  return (
    <div
      className="absolute z-10 -translate-x-1/2 -translate-y-[34px]"
      style={{ left: `${point.x}%`, top: `${point.y}%` }}
      data-testid={`zone-stop-${zone.id}`}
    >
      <div className="relative flex w-[152px] flex-col items-center text-center">
        {active && (
          <span
            className="absolute -right-2 -top-4 z-20"
            title="You are here"
            aria-label="You are here"
          >
            <RedPanda pose="welcome" className="size-10 drop-shadow-[0_3px_0_rgba(35,65,78,0.12)]" />
          </span>
        )}
        <svg
          viewBox="0 0 140 54"
          className="pointer-events-none absolute left-1/2 top-[44px] w-[128px] -translate-x-1/2"
          aria-hidden
        >
          <path
            d="M22 15 C28 32 46 44 70 48 C94 44 112 32 118 15 C104 30 88 36 70 36 C52 36 36 30 22 15 Z"
            fill={palette.rock}
            opacity="0.95"
          />
          <ellipse
            cx="70"
            cy="15"
            rx="48"
            ry="13"
            fill={palette.grass}
            stroke={palette.ink}
            strokeOpacity="0.22"
            strokeWidth="2"
          />
          <circle cx="32" cy="15" r="2.2" fill={palette.accent} opacity="0.8" />
          <circle cx="108" cy="13" r="1.8" fill={palette.accent} opacity="0.7" />
        </svg>
        {locked ? (
          <div aria-label={zoneAria(zone, index)} title={`Reach ${zone.unlockThreshold ?? 0}% in the previous zone`}>
            <ZoneBadge zone={zone} index={index} />
          </div>
        ) : (
          <Link
            to={`/app/quiz/${zone.id}`}
            data-testid={`link-quiz-zone-${zone.id}`}
            aria-label={zoneAria(zone, index)}
            className="group rounded-full outline-none focus-visible:ring-4 focus-visible:ring-primary/25"
          >
            <ZoneBadge zone={zone} index={index} />
          </Link>
        )}
        <p
          className={`mt-8 line-clamp-2 min-h-[2.3em] text-[11px] font-semibold leading-tight ${
            locked ? 'text-muted-foreground/70' : 'text-foreground'
          }`}
          title={zone.title}
        >
          {zone.title}
        </p>
        <StarRow value={stars} size={12} className="mt-1" />
      </div>
    </div>
  );
}

function StackStop({ zone, index, active }: { zone: Zone; index: number; active: boolean }) {
  const locked = zone.status === 'locked';
  const reviewDue = Boolean(zone.reviewDue) || zone.status === 'review_due';
  const mastered = zone.status === 'mastered' || zone.status === 'review_due';
  const stars = starsForMastery(zone.masteryScore);
  const action = mastered || reviewDue ? 'Review' : 'Explore';

  return (
    <div className="relative flex gap-4 pb-5 last:pb-0" data-testid={`zone-stop-${zone.id}`}>
      <div className="relative z-10 pt-1">
        <ZoneBadge zone={zone} index={index} size="stack" />
      </div>
      <div
        className={`min-w-0 flex-1 rounded-[12px] border p-4 transition-colors ${
          locked ? 'border-border/50 bg-muted/45' : 'border-border/80 bg-card'
        }`}
      >
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            Zone {String(index + 1).padStart(2, '0')}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              mastered
                ? 'bg-secondary/55 text-secondary-foreground'
                : locked
                  ? 'bg-muted text-muted-foreground'
                  : reviewDue
                    ? 'bg-accent/20 text-accent-foreground'
                    : 'bg-primary/10 text-primary'
            }`}
          >
            {STATUS_LABEL[reviewDue ? 'review_due' : zone.status]}
          </span>
          {active && (
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary/40 px-2 py-0.5 text-[10px] font-semibold text-secondary-foreground">
              <RedPanda pose="welcome" className="size-4" />
              You are here
            </span>
          )}
          <StarRow value={stars} size={12} className="ml-auto" />
        </div>
        <h3 className={`font-semibold tracking-tight ${locked ? 'text-muted-foreground' : ''}`}>{zone.title}</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {locked
            ? `Reach ${zone.unlockThreshold ?? 0}% in the previous zone to open this stop.`
            : `${Math.round(zone.masteryScore)}% familiar`}
        </p>
        {!locked && <ProgressBar value={zone.masteryScore} className="mt-3 h-1.5" />}
        <div className="mt-3 flex justify-end">
          {locked ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-2 text-[11px] font-semibold text-muted-foreground">
              <LockKeyhole className="size-3.5" /> Locked
            </span>
          ) : (
            <Link
              to={`/app/quiz/${zone.id}`}
              data-testid={`link-quiz-zone-${zone.id}`}
              aria-label={zoneAria(zone, index)}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-[11px] font-semibold text-primary-foreground"
            >
              <Play className="size-3.5" /> {action}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Mobile trail. The panda rides the dashed line from the finished stop down to
 * the stop that just opened, then the "You are here" chip takes over.
 */
function StackTrail({
  zones,
  activeIndex,
  crossing,
}: {
  zones: Zone[];
  activeIndex: number;
  crossing: PandaCrossing | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [walkDone, setWalkDone] = useState(!crossing);
  const [samples, setSamples] = useState<WalkPoint[] | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!crossing || !container) return undefined;
    let frame = window.requestAnimationFrame(() => {
      const fromStop = container.querySelector<HTMLElement>(
        `[data-testid="zone-stop-${crossing.fromId}"]`,
      );
      const toStop = container.querySelector<HTMLElement>(
        `[data-testid="zone-stop-${crossing.toId}"]`,
      );
      if (!fromStop || !toStop) {
        setWalkDone(true);
        return;
      }
      const rect = fromStop.getBoundingClientRect();
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Always bring the crossing into view: the walk is the reward for passing
      // the zone, so it should not start below the fold on a phone.
      if (rect.top < 88 || rect.bottom > window.innerHeight - 110) {
        fromStop.scrollIntoView({
          behavior: reduced ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      }
      const base = container.getBoundingClientRect();
      const badgeCenter = 32;
      const standAbove = 30;
      const startY = fromStop.getBoundingClientRect().top - base.top + badgeCenter - standAbove;
      const endY = toStop.getBoundingClientRect().top - base.top + badgeCenter - standAbove;
      setSamples(sampleTrailSegment({ x: 27, y: startY }, { x: 27, y: endY }, 24));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [crossing]);

  useEffect(() => {
    if (!crossing) return undefined;
    const timer = window.setTimeout(() => setWalkDone(true), WALKER_SAFETY_MS);
    return () => window.clearTimeout(timer);
  }, [crossing]);

  return (
    <div ref={containerRef} className="relative" data-testid="zone-trail-stack">
      <div className="absolute bottom-6 left-[27px] top-6 border-l-2 border-dashed border-border" aria-hidden />
      {zones.map((zone, index) => (
        <StackStop
          key={zone.id}
          zone={zone}
          index={index}
          active={index === activeIndex && walkDone}
        />
      ))}
      {crossing && samples && !walkDone && (
        <ZoneWalker samples={samples} onDone={() => setWalkDone(true)} />
      )}
    </div>
  );
}

function useIsDesktop() {
  const [matches, setMatches] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 1024px)').matches,
  );

  useEffect(() => {
    const mql = window.matchMedia('(min-width: 1024px)');
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  return matches;
}

export function ZoneTrail({
  zones,
  theme,
  crossing,
}: {
  zones: Zone[];
  theme: IslandTheme;
  crossing?: PandaCrossing | null;
}) {
  const palette = themePalette(theme);
  const boardRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const isDesktop = useIsDesktop();

  const fromIndex = crossing ? zones.findIndex((zone) => zone.id === crossing.fromId) : -1;
  const toIndex = crossing ? zones.findIndex((zone) => zone.id === crossing.toId) : -1;
  const crossingValid = Boolean(crossing) && fromIndex >= 0 && toIndex >= 0;
  const [walkDone, setWalkDone] = useState(!crossingValid);
  const walkRef = useRef<{ samples: WalkPoint[]; startPerch: WalkPoint; perch: WalkPoint } | null>(null);

  useEffect(() => {
    const element = boardRef.current;
    if (!element || !isDesktop) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [isDesktop]);

  useEffect(() => {
    if (!crossingValid) return undefined;
    const timer = window.setTimeout(() => setWalkDone(true), WALKER_SAFETY_MS);
    return () => window.clearTimeout(timer);
  }, [crossingValid]);

  // The desktop board can sit below the hero. Bring the departing stop into
  // view before the panda sets off, matching the mobile trail.
  useEffect(() => {
    if (!crossingValid || !isDesktop) return undefined;
    const board = boardRef.current;
    if (!board) return undefined;
    const timer = window.setTimeout(() => {
      const stop = board.querySelector<HTMLElement>(
        `[data-testid="zone-stop-${crossing?.fromId}"]`,
      );
      if (!stop) return;
      const rect = stop.getBoundingClientRect();
      if (rect.top >= 88 && rect.bottom <= window.innerHeight - 110) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({
        top: window.scrollY + rect.top - Math.max(88, window.innerHeight * 0.3),
        behavior: reduced ? 'auto' : 'smooth',
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [crossing, crossingValid, isDesktop]);

  if (zones.length === 0) {
    return (
      <div className="rounded-[14px] border border-dashed border-border bg-card/60 p-10 text-center">
        <Sparkles className="mx-auto mb-3 size-6 text-primary/60" />
        <p className="text-sm font-medium">No zones yet.</p>
        <p className="mt-1 text-xs text-muted-foreground">Approve your notes to shape the first stretch of the path.</p>
      </div>
    );
  }

  const perRow = width >= 860 ? 3 : 2;
  const points = trailPoints(zones.length, perRow);
  const rows = Math.ceil(zones.length / perRow);
  const boardHeight = Math.max(420, rows * 220 + 60);
  const activeIndex = zones.findIndex((zone) => zone.status !== 'locked' && zone.status !== 'mastered');

  if (!isDesktop) {
    return (
      <StackTrail
        zones={zones}
        activeIndex={activeIndex}
        crossing={crossingValid ? (crossing as PandaCrossing) : null}
      />
    );
  }

  if (crossingValid && width > 0 && !walkRef.current) {
    const px = sampleTrailSegment(points[fromIndex], points[toIndex]).map((point) => ({
      x: (point.x / 100) * width,
      y: (point.y / 100) * boardHeight,
    }));
    const end = px[px.length - 1];
    const fromPoint = points[fromIndex];
    walkRef.current = {
      samples: px,
      // Same shoulder of the badge where the resting panda sits ("You are
      // here"), so the panda is visible on the completed zone before it walks.
      startPerch: {
        x: (fromPoint.x / 100) * width + 64,
        y: (fromPoint.y / 100) * boardHeight - 10,
      },
      perch: { x: end.x + 64, y: end.y - 10 },
    };
  }
  const walk = walkRef.current;

  return (
    <div
      className="relative overflow-hidden rounded-[2.5rem] border border-border/60"
      style={{ background: `linear-gradient(180deg, ${palette.skyFrom} 0%, ${palette.skyTo} 100%)` }}
      data-testid="zone-trail"
    >
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            <span className="absolute left-[7%] top-[9%] h-10 w-28 rounded-full bg-white/65 blur-[2px] cloud-drift" />
            <span className="absolute right-[9%] top-[16%] h-8 w-20 rounded-full bg-white/55 blur-[2px] cloud-drift cloud-drift-slow" />
            <span className="absolute bottom-[12%] left-[16%] h-7 w-16 rounded-full bg-white/45 blur-[2px] cloud-drift" />
            <span className="absolute -right-10 -top-10 size-48 rounded-full bg-white/25 blur-2xl" />
          </div>

          <div ref={boardRef} className="relative" style={{ height: boardHeight }}>
            <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <path
                d={trailPath(points)}
                fill="none"
                stroke="#ffffff"
                strokeOpacity="0.55"
                strokeWidth="18"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={trailPath(points)}
                fill="none"
                stroke={palette.rockDark}
                strokeOpacity="0.55"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="0.4 2.6"
                pathLength="100"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            {zones.map((zone, index) => (
              <BoardStop
                key={zone.id}
                zone={zone}
                index={index}
                point={points[index]}
                palette={palette}
                active={index === activeIndex && walkDone}
              />
            ))}

            {walk && !walkDone && (
              <ZoneWalker
                samples={walk.samples}
                startPerch={walk.startPerch}
                perch={walk.perch}
                onDone={() => setWalkDone(true)}
              />
            )}
          </div>

          <div className="relative flex flex-wrap items-center justify-between gap-2 border-t border-white/40 bg-white/25 px-6 py-3 text-[11px] text-foreground/60 backdrop-blur-sm">
            <span className="inline-flex items-center gap-2">
              <span className="size-2.5 rounded-full bg-primary" /> Ready
              <span className="ml-2 size-2.5 rounded-full bg-secondary" /> Mastered
              <span className="ml-2 size-2.5 rounded-full bg-accent" /> Review due
              <span className="ml-2 size-2.5 rounded-full bg-muted-foreground/30" /> Locked
            </span>
            <span>Follow the trail — each stop is one focused recall session.</span>
      </div>
    </div>
  );
}

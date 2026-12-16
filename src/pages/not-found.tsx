import { useEffect } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { RedPanda } from '@/components/red-panda';
import { applyAppMeta } from '@/public/meta';

/**
 * The scene is drawn in the same ink-and-paper language as the island art:
 * a low mound, a dashed trail that goes nowhere, and a compass that cannot
 * make up its mind. The panda is the trail companion from the dashboard.
 */
function LostScene() {
  return (
    <div className="relative mx-auto aspect-[460/380] w-full max-w-[510px]">
      <svg
        viewBox="0 0 460 380"
        className="absolute inset-0 size-full overflow-visible"
        aria-hidden
        fill="none"
      >
        {/* soft chart rings */}
        <circle cx="232" cy="214" r="176" stroke="#2E2925" strokeOpacity=".06" />
        <circle cx="232" cy="214" r="122" stroke="#2E2925" strokeOpacity=".07" strokeDasharray="2 7" />

        {/* clouds */}
        <g className="lost-cloud" fill="#FFFFFF" opacity=".8">
          <ellipse cx="78" cy="78" rx="32" ry="12" />
          <circle cx="63" cy="72" r="10" />
          <circle cx="84" cy="67" r="14" />
        </g>
        <g className="lost-cloud lost-cloud--late" fill="#FFFFFF" opacity=".65">
          <ellipse cx="338" cy="128" rx="24" ry="9" />
          <circle cx="327" cy="123" r="8" />
          <circle cx="344" cy="119" r="10" />
        </g>

        {/* the trail that ends here */}
        <path
          className="lost-route"
          d="M14 346 C 52 346 66 314 102 306"
          stroke="#B85E3B"
          strokeOpacity=".65"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="14" cy="346" r="3.6" fill="#B85E3B" opacity=".7" />

        {/* island */}
        <path
          d="M98 320 C 110 291 156 280 230 280 C 304 280 350 290 362 315 C 370 332 322 345 230 345 C 138 345 92 334 98 320 Z"
          fill="#FBF6EC"
          stroke="#2E2925"
          strokeWidth="1.8"
        />
        <path d="M128 322 C 137 314 146 314 155 320" stroke="#2E2925" strokeOpacity=".25" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M308 319 C 317 311 326 311 335 318" stroke="#2E2925" strokeOpacity=".25" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M232 335 C 241 331 250 331 259 335" stroke="#2E2925" strokeOpacity=".16" strokeWidth="1.7" strokeLinecap="round" />
        <ellipse cx="232" cy="293" rx="66" ry="8" fill="#2E2925" opacity=".1" />

        {/* ripples */}
        <g stroke="#2E2925" strokeOpacity=".3" strokeWidth="1.6" strokeLinecap="round">
          <path className="lost-ripple" d="M118 360 C 130 354 143 354 155 360" />
          <path className="lost-ripple lost-ripple--late" d="M236 368 C 250 362 266 362 280 368" />
          <path className="lost-ripple" d="M312 358 C 322 353 333 353 343 358" />
        </g>

        {/* the panda, standing on the mound */}
        <svg x="132" y="99" width="196" height="196" overflow="visible">
          <RedPanda pose="lost" />
        </svg>

        {/* compass, needle undecided */}
        <g>
          <circle cx="384" cy="82" r="36" fill="#FBF6EC" stroke="#2E2925" strokeOpacity=".5" strokeWidth="1.6" />
          <circle cx="384" cy="82" r="27" stroke="#2E2925" strokeOpacity=".18" strokeWidth="1.2" />
          <g stroke="#2E2925" strokeOpacity=".4" strokeWidth="1.4" strokeLinecap="round">
            <path d="M384 50 L384 55" />
            <path d="M384 109 L384 114" />
            <path d="M352 82 L357 82" />
            <path d="M411 82 L416 82" />
          </g>
          <g className="lost-compass-needle">
            <path d="M384 55 L390 86 L384 82 Z" fill="#B85E3B" />
            <path d="M384 109 L378 78 L384 82 Z" fill="#2E2925" opacity=".35" />
          </g>
          <circle cx="384" cy="82" r="2.8" fill="#2E2925" />
        </g>
      </svg>

      <span
        aria-hidden
        className="lost-float pointer-events-none absolute left-[66%] top-[4%] select-none font-display text-5xl italic text-accent/70"
      >
        ?
      </span>
      <span
        aria-hidden
        className="lost-float lost-float--late pointer-events-none absolute left-[8%] top-[26%] select-none font-display text-2xl italic text-primary/35"
      >
        ?
      </span>
    </div>
  );
}

export default function NotFound() {
  const { pathname } = useLocation();
  const shown = pathname.length > 44 ? `${pathname.slice(0, 44)}…` : pathname;

  // A 404 reached through the router keeps the previous page's head otherwise:
  // wrong title, indexable robots meta. The Worker already sends noindex with
  // the 404 shell, so this keeps the client in step with it.
  useEffect(() => {
    applyAppMeta(
      'Page not found — Memorisle',
      'This page has drifted off the map. Head back to Memorisle to keep exploring your notes.',
    );
  }, []);

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-background">
      <div className="lost-grid pointer-events-none absolute inset-0" aria-hidden />

      <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[1180px] flex-col px-6 py-6 sm:px-10 sm:py-8">
        <header className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Memorisle home">
            <img src="/logo-mark.png" alt="" aria-hidden className="size-8 rounded-[9px] object-cover" />
            <span className="text-[13px] font-semibold tracking-[-0.02em]">Memorisle</span>
          </Link>
          <span className="field-label">Page 404</span>
        </header>

        <main className="grid flex-1 items-center gap-8 py-10 lg:grid-cols-[1.05fr_.95fr] lg:gap-14">
          <div className="max-w-xl">
            <p className="field-label mb-5 text-accent">404 · off the map</p>
            <h1 className="font-display text-[clamp(2.9rem,6.4vw,5rem)] leading-[.92] tracking-[-0.04em]">
              This island
              <br />
              isn’t on <em className="text-primary">the map.</em>
            </h1>
            <p className="mt-6 max-w-md text-sm leading-relaxed text-muted-foreground">
              The page you followed has drifted off the chart. Check the address, or let the panda walk you back to somewhere familiar.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link
                to="/"
                data-testid="link-not-found-home"
                className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5"
              >
                <ArrowLeft className="size-4" /> Back to overview
              </Link>
              <Link
                to="/app"
                data-testid="link-not-found-app"
                className="inline-flex items-center gap-2 text-sm font-semibold text-foreground/70 transition-colors hover:text-foreground"
              >
                Open your study map <ArrowRight className="size-4" />
              </Link>
            </div>

            <p className="mt-9 truncate font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
              You asked for <span className="text-foreground/60">{shown}</span>
            </p>
          </div>

          <LostScene />
        </main>

        <footer className="flex items-center justify-between border-t border-border/70 pt-4">
          <span className="field-label">Memorisle · study islands</span>
          <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground/60 sm:block">
            Every path leads somewhere
          </span>
        </footer>
      </div>
    </div>
  );
}

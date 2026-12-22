import { ArrowRight, ArrowUpRight, Compass, Sparkles } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BrandMark } from '@/components/brand';
import { usePageMeta } from './meta';
import { SITE_NAME, type PublicPath } from './site';

const sectionLinks = [
  { label: 'How it works', hash: 'how-it-works' },
  { label: 'Why it sticks', hash: 'why-it-sticks' },
  { label: 'Try a question', hash: 'sample-quiz' },
  { label: 'FAQ', hash: 'faq' },
] as const;

function Brand() {
  return (
    <Link to="/" className="group inline-flex items-center" aria-label="Memorisle home">
      <BrandMark
        size="md"
        className="gap-2.5 transition-transform group-hover:-rotate-2"
        markClassName="shadow-[0_1px_0_rgba(34,47,42,.18)]"
      />
    </Link>
  );
}

function PublicHeader({ path }: { path: PublicPath }) {
  const sectionHref = (hash: string) => (path === '/' ? `#${hash}` : `/#${hash}`);

  return (
    <header className="relative z-40 border-b border-border/70 bg-background/92 backdrop-blur-md">
      <div className="mx-auto flex h-[68px] w-full max-w-[1180px] items-center gap-5 px-5 sm:px-8">
        <Brand />

        <nav className="ml-6 hidden items-center gap-6 md:flex" aria-label="Memorisle">
          {sectionLinks.map((link) => (
            <a
              key={link.hash}
              href={sectionHref(link.hash)}
              className="text-[13px] font-medium text-foreground/62 transition-colors hover:text-foreground"
            >
              {link.label}
            </a>
          ))}
          <Link to="/about" className="text-[13px] font-medium text-foreground/62 transition-colors hover:text-foreground">
            About
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <Link
            to="/login"
            className="hidden rounded-full px-3 py-2 text-[13px] font-semibold text-foreground/70 transition-colors hover:bg-secondary/50 hover:text-foreground sm:inline-flex"
          >
            Sign in
          </Link>
          <Link
            to="/login"
            data-testid="link-public-start"
            className="btn-pop px-4 py-2 text-[12px] font-semibold"
          >
            Start free <ArrowRight className="btn-pop-arrow size-3.5" />
          </Link>
        </div>
      </div>

      <nav
        className="flex gap-4 overflow-x-auto border-t border-border/60 px-5 py-2.5 md:hidden"
        aria-label="Memorisle sections"
      >
        {sectionLinks.map((link) => (
          <a
            key={link.hash}
            href={sectionHref(link.hash)}
            className="shrink-0 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground transition-colors hover:text-foreground"
          >
            {link.label}
          </a>
        ))}
        <Link
          to="/about"
          className="shrink-0 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground transition-colors hover:text-foreground"
        >
          About
        </Link>
      </nav>
    </header>
  );
}

function PublicFooter({ path }: { path: PublicPath }) {
  const sectionHref = (hash: string) => (path === '/' ? `#${hash}` : `/#${hash}`);

  return (
    <footer className="border-t border-border/80 bg-card/55">
      <div className="mx-auto w-full max-w-[1180px] px-5 py-12 sm:px-8 sm:py-14">
        <div className="grid gap-10 md:grid-cols-[1.35fr_.75fr_.75fr_.75fr]">
          <div>
            <Brand />
            <p className="mt-4 max-w-[28ch] text-sm leading-relaxed text-muted-foreground">
              Notes in. A map out. Bite-sized quizzes and spaced reviews that make the ideas stay.
            </p>
            <p className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-border/80 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
              <Sparkles className="size-3 text-accent" /> Built for curious students
            </p>
          </div>

          <div>
            <p className="field-label mb-4">Explore</p>
            <ul className="space-y-3 text-sm text-foreground/65">
              <li><a href={sectionHref('how-it-works')} className="transition-colors hover:text-foreground">How it works</a></li>
              <li><a href={sectionHref('why-it-sticks')} className="transition-colors hover:text-foreground">Why it sticks</a></li>
              <li><a href={sectionHref('sample-quiz')} className="transition-colors hover:text-foreground">Sample quiz</a></li>
              <li><a href={sectionHref('faq')} className="transition-colors hover:text-foreground">FAQ</a></li>
            </ul>
          </div>

          <div>
            <p className="field-label mb-4">Memorisle</p>
            <ul className="space-y-3 text-sm text-foreground/65">
              <li><Link to="/about" className="transition-colors hover:text-foreground">About</Link></li>
              <li><Link to="/login" className="transition-colors hover:text-foreground">Start studying</Link></li>
              <li><Link to="/login" className="transition-colors hover:text-foreground">Sign in</Link></li>
              <li>
                {path === '/privacy' ? (
                  <a href="mailto:support@memorisle.com" className="inline-flex items-center gap-1 break-all transition-colors hover:text-foreground">
                    support@memorisle.com
                  </a>
                ) : (
                  <a href="https://github.com/tinkery25/memorisle" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 transition-colors hover:text-foreground">
                    Project notes <ArrowUpRight className="size-3" />
                  </a>
                )}
              </li>
            </ul>
          </div>

          <div>
            <p className="field-label mb-4">The fine print</p>
            <ul className="space-y-3 text-sm text-foreground/65">
              <li><Link to="/privacy" className="transition-colors hover:text-foreground">Privacy</Link></li>
              <li><Link to="/terms" className="transition-colors hover:text-foreground">Terms</Link></li>
              <li><a href="/sitemap.xml" className="transition-colors hover:text-foreground">Sitemap</a></li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-border/70 pt-5 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 {SITE_NAME}. Study islands for your own notes.</p>
          <p className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em]">
            <Compass className="size-3" /> Every path leads back to the page
          </p>
        </div>
      </div>
    </footer>
  );
}

export function PublicLayout({ path, children }: { path: PublicPath; children: ReactNode }) {
  const location = useLocation();
  usePageMeta(path);

  useEffect(() => {
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <a
        href="#public-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <PublicHeader path={path} />
      <main id="public-main">{children}</main>
      <PublicFooter path={path} />
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  copy,
  align = 'left',
}: {
  eyebrow: string;
  title: ReactNode;
  copy?: ReactNode;
  align?: 'left' | 'center';
}) {
  return (
    <div className={align === 'center' ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
      <p className="field-label mb-4 text-accent">{eyebrow}</p>
      <h2 className="font-display text-[clamp(2rem,4.4vw,3.55rem)] leading-[.98] tracking-[-0.045em] text-balance">{title}</h2>
      {copy && <p className="mt-5 text-[15px] leading-relaxed text-muted-foreground">{copy}</p>}
    </div>
  );
}

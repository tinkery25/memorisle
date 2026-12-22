import type { ReactNode } from 'react';
import { ScrollText } from 'lucide-react';
import { SITE_LAST_UPDATED } from './site';

export function LegalArticle({
  eyebrow,
  title,
  intro,
  contactHref = 'https://github.com/tinkery25/memorisle/issues',
  contactLabel = 'Ask a question',
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  intro: ReactNode;
  contactHref?: string;
  contactLabel?: string;
  children: ReactNode;
}) {
  return (
    <>
      <section className="relative overflow-hidden border-b border-border/70">
        <div className="atlas-grid atlas-fade pointer-events-none absolute inset-0 opacity-45" aria-hidden />
        <div className="relative mx-auto w-full max-w-[1180px] px-5 pb-14 pt-14 sm:px-8 sm:pb-16 sm:pt-20">
          <p className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
            <ScrollText className="size-3 text-accent" /> {eyebrow}
          </p>
          <h1 className="mt-6 max-w-[24ch] font-display text-[clamp(2.8rem,6vw,4.8rem)] leading-[.92] tracking-[-0.05em]">
            {title}
          </h1>
          <div className="mt-6 max-w-[62ch] text-[14px] leading-relaxed text-muted-foreground">{intro}</div>
          <p className="mt-6 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground/70">
            Last updated {SITE_LAST_UPDATED}
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1180px] px-5 py-14 sm:px-8 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-16">
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <p className="field-label mb-4">On this page</p>
            <p className="text-[12px] leading-relaxed text-muted-foreground">
              Plain language, no dark patterns. If anything here is unclear, ask before you upload.
            </p>
            <a
              href={contactHref}
              target={contactHref.startsWith('http') ? '_blank' : undefined}
              rel={contactHref.startsWith('http') ? 'noreferrer' : undefined}
              className="mt-4 inline-flex break-all text-[12px] font-semibold text-primary transition-colors hover:text-accent"
            >
              {contactLabel}
            </a>
          </aside>
          <article className="min-w-0 max-w-[72ch] space-y-8">{children}</article>
        </div>
      </section>
    </>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-[18px] font-semibold tracking-tight">{title}</h2>
      <div className="mt-3 space-y-3 text-[14px] leading-relaxed text-foreground/75">{children}</div>
    </section>
  );
}

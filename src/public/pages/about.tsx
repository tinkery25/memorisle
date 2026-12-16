import { ArrowRight, Compass, Feather, Gem, Map as MapIcon, ScanText, ShieldCheck, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SectionHeading } from '../public-layout';
import { FEATURE_LIST } from '../site';

const PRINCIPLES = [
  {
    icon: MapIcon,
    title: 'Progress should be visible',
    text: 'A percentage in a menu is easy to ignore. A route with cleared zones, locked stops and a companion waiting on the trail is easier to come back to.',
  },
  {
    icon: Sparkles,
    title: 'Retrieval beats rereading',
    text: 'Every zone asks you to produce an answer before showing it. The questions are short, the explanations are written out, and the answer key stays out of your browser until you commit.',
  },
  {
    icon: ScanText,
    title: 'Your notes stay your notes',
    text: 'Memorisle does not replace your course material. It turns the pages you already have into practice, and it shows you where a transcript or a generated question may be unsure.',
  },
  {
    icon: ShieldCheck,
    title: 'Honest about the machine',
    text: 'AI helps read handwriting, split notes into zones and draft questions. It can still be wrong. You stay the editor, and the source page is always the authority.',
  },
] as const;

export default function AboutPage() {
  return (
    <>
      <section className="relative overflow-hidden border-b border-border/70">
        <div className="atlas-grid atlas-fade pointer-events-none absolute inset-0 opacity-55" aria-hidden />
        <div className="relative mx-auto w-full max-w-[1180px] px-5 pb-16 pt-14 sm:px-8 sm:pb-20 sm:pt-20">
          <p className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
            <Compass className="size-3 text-accent" /> About Memorisle
          </p>
          <h1 className="mt-6 max-w-[20ch] font-display text-[clamp(3rem,6.6vw,5.4rem)] leading-[.9] tracking-[-0.05em]">
            Studying should feel like <em className="text-primary">going somewhere.</em>
          </h1>
          <p className="mt-7 max-w-[62ch] text-[15px] leading-relaxed text-muted-foreground sm:text-base">
            Memorisle is a small, independent study app built on one stubborn observation: rereading feels productive
            while you are doing it, and disappears by the exam. So the app turns your own notes into a map of short
            quizzes, spreads the reviews out over time, and gives every cleared idea a place to live.
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1180px] px-5 py-16 sm:px-8 sm:py-20">
        <SectionHeading
          eyebrow="What it is for"
          title={
            <>
              A study loop,
              <br />
              not another <em className="text-primary">library.</em>
            </>
          }
          copy="Memorisle is not a note-taking app and it is not a course. It is the practice layer between the notes you already have and the exam you are preparing for."
        />

        <div className="mt-12 grid gap-4 md:grid-cols-2">
          {PRINCIPLES.map(({ icon: Icon, title, text }) => (
            <article key={title} className="rounded-[18px] border border-border/85 bg-card p-6 sm:p-7">
              <span className="grid size-10 place-items-center rounded-full border border-primary/20 bg-background text-primary">
                <Icon className="size-4.5" strokeWidth={1.8} />
              </span>
              <h2 className="mt-4 text-[16px] font-semibold tracking-tight">{title}</h2>
              <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">{text}</p>
            </article>
          ))}
        </div>

        <div className="mt-4 rounded-[20px] border border-border/80 bg-secondary/30 p-6 sm:p-8">
          <div className="grid gap-8 lg:grid-cols-[.9fr_1.1fr] lg:gap-12">
            <div>
              <p className="field-label text-accent">Built, not promised</p>
              <h2 className="mt-3 font-display text-[clamp(1.9rem,3.6vw,2.9rem)] leading-[1] tracking-[-0.04em]">
                Everything below is in the app today.
              </h2>
              <p className="mt-4 max-w-md text-[13px] leading-relaxed text-muted-foreground">
                No waitlist theatre. Pro features and paid billing are not live, which is why the free loop is the
                whole product for now.
              </p>
              <Link
                to="/login?mode=signup"
                className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-primary transition-colors hover:text-accent"
              >
                Try it with one page <ArrowRight className="size-4" />
              </Link>
            </div>
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {FEATURE_LIST.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-[13px] leading-snug text-foreground/75">
                  <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                    <Feather className="size-2.5" strokeWidth={2.4} />
                  </span>
                  {feature}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="border-y border-border/70 bg-card/40">
        <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <div>
            <p className="field-label text-accent">What it is not</p>
            <h2 className="mt-3 font-display text-[clamp(2rem,4vw,3.2rem)] leading-[1] tracking-[-0.04em]">
              Clear about the limits.
            </h2>
            <p className="mt-5 max-w-lg text-[14px] leading-relaxed text-muted-foreground">
              Memorisle is a practice tool, not a teacher, a citation, or a guarantee. If a generated question looks
              wrong, trust your notes. If a handwritten word was misread, fix the transcript before the quiz is made.
            </p>
          </div>
          <ul className="space-y-4">
            {[
              ['Not a replacement for your course', 'Your syllabus, lecturer and textbook are still the source of truth.'],
              ['Not a flashcard clone', 'Zones are built from your pages, with explanations and a review rhythm attached.'],
              ['Not a data business', 'There are no ads, no third-party analytics scripts and no selling of study data.'],
              ['Not finished forever', 'Features will change. When they do, this page and the changelog will say so plainly.'],
            ].map(([title, text]) => (
              <li key={title} className="rounded-[14px] border border-border/75 bg-background/70 p-4">
                <p className="text-[13px] font-semibold">{title}</p>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="px-5 py-16 sm:px-8 sm:py-20">
        <div className="relative mx-auto flex w-full max-w-[1180px] flex-col items-start justify-between gap-6 overflow-hidden rounded-[24px] bg-sidebar px-6 py-10 text-sidebar-foreground sm:px-10 lg:flex-row lg:items-center">
          <div className="relative">
            <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-sidebar-primary">The open page</p>
            <h2 className="mt-3 max-w-[20ch] font-display text-[clamp(2rem,4vw,3.2rem)] leading-[.98] tracking-[-0.04em]">
              Bring a page. See what the map does with it.
            </h2>
          </div>
          <Link
            to="/login?mode=signup"
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-sidebar-primary px-6 py-3.5 text-sm font-semibold text-sidebar-primary-foreground transition-transform hover:-translate-y-0.5"
          >
            <Gem className="size-4" /> Start free <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>
    </>
  );
}

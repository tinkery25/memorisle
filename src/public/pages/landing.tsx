import {
  ArrowRight,
  CalendarCheck2,
  Check,
  Compass,
  Flame,
  Gem,
  Map as MapIcon,
  ScanText,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { IslandScene } from '@/components/island-art';
import { Confetti } from '@/components/celebration';
import { ExplorerTurn, RedPanda } from '@/components/red-panda';
import { HOW_IT_WORKS, LANDING_FAQS } from '../site';
import { SectionHeading } from '../public-layout';

/* -------------------------------------------------------------------------- */
/*  The opening illustration: an example map, not a screenshot of real data.  */
/* -------------------------------------------------------------------------- */

function MapCard({
  theme,
  title,
  progress,
  zones,
  className = '',
}: {
  theme: 'meadow' | 'desert' | 'crystal';
  title: string;
  progress: string;
  zones: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="overflow-hidden rounded-[18px] border border-border/80 bg-background">
        <IslandScene theme={theme} showStars={false} className="h-[142px] w-full sm:h-[176px]" />
      </div>
      <div className="relative z-10 -mt-5 mx-2 rounded-[12px] border border-border bg-card/95 p-3 shadow-[0_10px_30px_-24px_rgba(34,47,42,.65)]">
        <p className="truncate text-[12px] font-semibold tracking-tight">{title}</p>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
          <span className="block h-full rounded-full bg-primary" style={{ width: progress }} />
        </div>
        <p className="mt-1.5 font-mono text-[8px] uppercase tracking-[0.12em] text-muted-foreground">{zones}</p>
      </div>
    </div>
  );
}

function ExampleMap() {
  return (
    <div className="relative mx-auto w-full max-w-[570px]" aria-label="Illustration of an example Memorisle map with two islands, a trail and the trail companion">
      <div className="absolute -inset-6 rounded-[48px] bg-secondary/40 blur-2xl" aria-hidden />
      <div className="relative overflow-hidden rounded-[30px] border border-border bg-card p-4 shadow-[0_36px_90px_-58px_rgba(34,47,42,.65)] sm:p-5">
        <div className="atlas-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden />
        <div className="relative flex items-center justify-between gap-3">
          <span className="field-label">Example map</span>
          <span className="rounded-full border border-border/80 bg-background/85 px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.14em] text-muted-foreground">
            3 islands · 9 zones
          </span>
        </div>

        <div className="relative mt-4 grid grid-cols-2 gap-3 sm:gap-4">
          <MapCard
            theme="meadow"
            title="Cell biology"
            progress="72%"
            zones="3 of 4 zones mapped"
            className="translate-y-5"
          />
          <MapCard
            theme="desert"
            title="Organic chemistry"
            progress="38%"
            zones="2 of 5 zones mapped"
            className="-translate-y-1"
          />
        </div>

        <div className="relative mt-1 flex justify-center">
          <svg viewBox="0 0 180 92" className="hero-route h-[74px] w-[180px] overflow-visible" aria-hidden fill="none">
            <path
              className="dash-flow"
              d="M14 20 C 44 76 118 76 164 24"
              stroke="#B85E3B"
              strokeOpacity=".6"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="4 8"
            />
            <circle cx="14" cy="20" r="3.5" fill="#B85E3B" opacity=".7" />
            <circle cx="164" cy="24" r="3.5" fill="#B85E3B" opacity=".7" />
          </svg>
          <div className="pointer-events-none absolute left-1/2 top-0 z-10 -translate-x-1/2">
            <ExplorerTurn
              travelCss={124}
              liftLogical={10}
              className="h-[68px] w-auto drop-shadow-[0_12px_18px_rgba(34,47,42,.18)]"
            />
          </div>
        </div>

        <div className="relative mt-0 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-border/75 bg-background/88 px-3 py-2.5 backdrop-blur">
          <span className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.13em] text-muted-foreground">
            <Sparkles className="size-3 text-accent" /> Quiz · 10 questions
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.13em] text-muted-foreground">
            <CalendarCheck2 className="size-3 text-primary" /> Next review in 3 days
          </span>
        </div>
      </div>

      <Sparkles className="float-soft pointer-events-none absolute -left-5 top-10 size-7 text-accent/70" aria-hidden />
      <Sparkles className="float-soft float-soft-delay pointer-events-none absolute -right-4 top-52 size-6 text-primary/50" aria-hidden />

      <div className="pointer-events-none absolute -right-3 top-28 hidden sm:block">
        <div className="float-soft rotate-3 rounded-[10px] border border-border bg-background px-3 py-2 shadow-sm">
          <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-primary">+45 XP</span>
          <span className="ml-2 text-[10px] text-muted-foreground">zone cleared</span>
        </div>
      </div>
      <div className="pointer-events-none absolute -left-4 bottom-24 hidden sm:block">
        <div className="float-soft float-soft-delay -rotate-3 rounded-[10px] border border-accent/30 bg-accent/10 px-3 py-2 shadow-sm">
          <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-accent">
            <CalendarCheck2 className="size-3" /> Review due
          </span>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  The route                                                                  */
/* -------------------------------------------------------------------------- */

const STEP_ICONS = [UploadCloud, ScanText, MapIcon, CalendarCheck2];

function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-24 border-y border-border/70 bg-card/35">
      <div className="mx-auto w-full max-w-[1180px] px-5 py-20 sm:px-8 sm:py-24">
        <div className="reveal grid gap-8 lg:grid-cols-[.95fr_1.05fr] lg:items-end">
          <SectionHeading
            eyebrow="The route"
            title={
              <>
                Four stops from <em className="text-primary">paper</em> to memory.
              </>
            }
          />
          <p className="max-w-lg text-[15px] leading-relaxed text-muted-foreground lg:justify-self-end">
            No blank page and no setup marathon. You bring the notes; Memorisle draws the route, quizzes each stop,
            and brings the tricky bits back at the right time.
          </p>
        </div>

        <ol className="relative mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="absolute left-8 right-8 top-[38px] hidden border-t border-dashed border-border xl:block" aria-hidden />
          {HOW_IT_WORKS.map((step, index) => {
            const Icon = STEP_ICONS[index];
            return (
              <li
                key={step.step}
                className="reveal group relative rounded-[18px] border-2 border-border/80 bg-card p-5 shadow-[0_5px_0_hsl(var(--border)/.7)] transition-all duration-300 hover:-translate-y-1.5 hover:border-primary/45 hover:shadow-[0_9px_0_hsl(var(--border)/.7)]"
              >
                <div className="mb-5 flex items-center justify-between">
                  <span className="relative z-10 grid size-[46px] place-items-center rounded-full border-2 border-primary/25 bg-background text-primary transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110">
                    <Icon className="size-5" strokeWidth={1.8} />
                  </span>
                  <span className="font-display text-4xl italic text-accent/70 transition-transform duration-300 group-hover:rotate-6">{step.step}</span>
                </div>
                <h3 className="text-[15px] font-semibold tracking-tight">{step.title}</h3>
                <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">{step.text}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Why it sticks                                                              */
/* -------------------------------------------------------------------------- */

function TrailIllustration() {
  return (
    <div className="relative mt-8 overflow-hidden rounded-[18px] border border-border/80 bg-background p-5">
      <div className="atlas-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden />
      <div className="relative flex items-center justify-between gap-2">
        <span className="field-label">A trail, mid-week</span>
        <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-primary">2 of 4 zones</span>
      </div>
      <svg viewBox="0 0 430 120" className="relative mt-5 h-[116px] w-full overflow-visible" fill="none" aria-hidden>
        <path
          d="M30 88 C 100 88 104 32 170 32 C 236 32 242 88 310 88 C 360 88 380 62 402 58"
          stroke="#2E2925"
          strokeOpacity=".3"
          strokeWidth="1.5"
          strokeDasharray="3 7"
        />
        <circle cx="30" cy="88" r="9" fill="#2E2925" opacity=".08" />
        <circle cx="30" cy="88" r="5" fill="#5C7A5E" />
        <circle cx="170" cy="32" r="9" fill="#2E2925" opacity=".08" />
        <circle cx="170" cy="32" r="5" fill="#B85E3B" />
        <circle cx="310" cy="88" r="9" fill="#2E2925" opacity=".08" />
        <circle cx="310" cy="88" r="5" fill="#D9BE95" stroke="#2E2925" strokeOpacity=".35" />
        <circle cx="402" cy="58" r="9" fill="#2E2925" opacity=".08" />
        <circle cx="402" cy="58" r="5" fill="#D9BE95" stroke="#2E2925" strokeOpacity=".35" />
      </svg>
      <div className="absolute left-[39%] top-[2%]">
        <RedPanda pose="welcome" className="h-[86px] w-auto" />
      </div>
      <div className="relative mt-1 flex justify-between gap-2 text-center">
        <div className="w-1/4">
          <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-primary">Cleared</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Cell basics</p>
        </div>
        <div className="w-1/4">
          <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-accent">You are here</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Membranes</p>
        </div>
        <div className="w-1/4">
          <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-muted-foreground">Locked</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Energy</p>
        </div>
        <div className="w-1/4">
          <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-muted-foreground">Next</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Division</p>
        </div>
      </div>
    </div>
  );
}

function QuizSnippet() {
  return (
    <div className="mt-7 rounded-[16px] border border-border/80 bg-background p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-muted-foreground">Question 03 / 10</span>
        <span className="rounded-full bg-primary/10 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.12em] text-primary">Recall</span>
      </div>
      <p className="mt-3 text-[13px] font-semibold leading-snug">Which of these is active recall?</p>
      <div className="mt-3 space-y-2 text-[11px]">
        <div className="flex items-center gap-2 rounded-[9px] border border-border/70 px-3 py-2 text-muted-foreground">
          <span className="grid size-4 place-items-center rounded-full border border-border font-mono text-[8px]">A</span>
          Rereading a highlighted page
        </div>
        <div className="flex items-center gap-2 rounded-[9px] border border-primary/35 bg-primary/10 px-3 py-2 font-medium text-primary">
          <span className="grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-2.5" strokeWidth={3} /></span>
          Answering a question from memory
        </div>
        <div className="flex items-center gap-2 rounded-[9px] border border-border/70 px-3 py-2 text-muted-foreground">
          <span className="grid size-4 place-items-center rounded-full border border-border font-mono text-[8px]">C</span>
          Copying the slide again
        </div>
      </div>
      <p className="mt-3 border-t border-border/70 pt-3 text-[11px] leading-relaxed text-muted-foreground">
        Retrieval feels harder than rereading. That is the point: it is the practice that makes the memory.
      </p>
    </div>
  );
}

function ReviewTimeline() {
  return (
    <div className="mt-8 rounded-[16px] border border-border/80 bg-background p-5">
      <div className="flex items-center gap-2">
        {[
          ['Day 1', true],
          ['Day 3', true],
          ['Day 7', false],
        ].map(([label, filled], index) => (
          <div key={String(label)} className="flex flex-1 items-center gap-2">
            <span
              className={`grid size-8 shrink-0 place-items-center rounded-full border font-mono text-[9px] ${
                filled ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground'
              }`}
            >
              {filled ? <Check className="size-3.5" strokeWidth={3} /> : index + 1}
            </span>
            <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">{label}</span>
            {index < 2 && <span className="hidden flex-1 border-t border-dashed border-border sm:block" aria-hidden />}
          </div>
        ))}
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
        A strong first pass stretches the gap. A shaky one brings the zone back sooner.
      </p>
    </div>
  );
}

function HandwritingSnippet() {
  return (
    <div className="mt-8 rounded-[16px] border border-border/80 bg-background p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-muted-foreground">Transcript</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-accent">
          <ScanText className="size-3" /> Check this word
        </span>
      </div>
      <p className="mt-4 font-display text-[22px] leading-snug tracking-[-0.02em]">
        The <span className="rounded-[4px] bg-accent/15 px-1 text-accent underline decoration-accent/50 decoration-wavy underline-offset-4">mitochondria</span> is the powerhouse of the cell.
      </p>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Low-confidence words are flagged, not silently guessed. Fix the transcript, then build the island.
      </p>
    </div>
  );
}

function EnergyMeter() {
  return (
    <div className="mt-8 rounded-[16px] border border-border/80 bg-background p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-muted-foreground">Study energy</span>
        <span className="inline-flex items-center gap-1 font-mono text-[9px] text-primary"><Flame className="size-3" /> 4 / 5</span>
      </div>
      <div className="mt-3 flex gap-1.5">
        {Array.from({ length: 5 }).map((_, index) => (
          <span key={index} className={`h-2 flex-1 rounded-full ${index < 4 ? 'bg-primary' : 'bg-primary/30'}`} />
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <span className="rounded-full border border-border/80 px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">1 back / 6 hours</span>
        <span className="rounded-full border border-border/80 px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">Reviews cost 0</span>
        <span className="rounded-full border border-border/80 px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-muted-foreground">1 per new zone</span>
      </div>
    </div>
  );
}

function WhyItSticks() {
  return (
    <section id="why-it-sticks" className="scroll-mt-24">
      <div className="mx-auto w-full max-w-[1180px] px-5 py-20 sm:px-8 sm:py-24">
        <div className="reveal flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading
            eyebrow="Why it sticks"
            title={
              <>
                Less rereading.
                <br />
                More <em className="text-primary">remembering.</em>
              </>
            }
          />
          <p className="max-w-md text-[15px] leading-relaxed text-muted-foreground lg:pb-2">
            Memorisle is built around retrieval, spacing and visible progress. None of it is magic; all of it is
            easier when the page looks like somewhere you want to go.
          </p>
        </div>

        <div className="mt-12 grid gap-4 lg:grid-cols-12">
          <article className="reveal-soft rounded-[20px] border-2 border-border/80 bg-card p-6 shadow-[0_4px_0_hsl(var(--border)/.55)] transition-transform duration-300 hover:-translate-y-1 lg:col-span-7 sm:p-7">
            <div className="flex items-center gap-2 text-primary">
              <MapIcon className="size-4" strokeWidth={1.8} />
              <span className="font-mono text-[9px] uppercase tracking-[0.16em]">The map</span>
            </div>
            <h3 className="mt-3 font-display text-[30px] leading-[1.02] tracking-[-0.035em]">See how far the ideas have travelled.</h3>
            <p className="mt-3 max-w-lg text-[13px] leading-relaxed text-muted-foreground">
              Mastery is not a mystery percentage. Every zone has a place on the trail, every island shows what is
              cleared, and the panda is always standing on your next stop.
            </p>
            <TrailIllustration />
          </article>

          <article className="reveal-soft rounded-[20px] border-2 border-border/80 bg-card p-6 shadow-[0_4px_0_hsl(var(--border)/.55)] transition-transform duration-300 hover:-translate-y-1 lg:col-span-5 sm:p-7">
            <div className="flex items-center gap-2 text-accent">
              <Sparkles className="size-4" strokeWidth={1.8} />
              <span className="font-mono text-[9px] uppercase tracking-[0.16em]">Active recall</span>
            </div>
            <h3 className="mt-3 font-display text-[30px] leading-[1.02] tracking-[-0.035em]">Questions first. Highlights never.</h3>
            <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
              Ten questions at a time, four options each, and an explanation after you commit. The answer key never
              reaches your browser before you choose.
            </p>
            <QuizSnippet />
          </article>

          <article className="reveal-soft rounded-[20px] border-2 border-border/80 bg-card p-6 shadow-[0_4px_0_hsl(var(--border)/.55)] transition-transform duration-300 hover:-translate-y-1 sm:p-7 lg:col-span-4">
            <div className="flex items-center gap-2 text-primary">
              <CalendarCheck2 className="size-4" strokeWidth={1.8} />
              <span className="font-mono text-[9px] uppercase tracking-[0.16em]">Spaced review</span>
            </div>
            <h3 className="mt-3 font-display text-[27px] leading-[1.03] tracking-[-0.03em]">The right idea, back at the right time.</h3>
            <ReviewTimeline />
          </article>

          <article className="reveal-soft rounded-[20px] border-2 border-border/80 bg-card p-6 shadow-[0_4px_0_hsl(var(--border)/.55)] transition-transform duration-300 hover:-translate-y-1 sm:p-7 lg:col-span-4">
            <div className="flex items-center gap-2 text-accent">
              <ScanText className="size-4" strokeWidth={1.8} />
              <span className="font-mono text-[9px] uppercase tracking-[0.16em]">Your handwriting</span>
            </div>
            <h3 className="mt-3 font-display text-[27px] leading-[1.03] tracking-[-0.03em]">Notes that look like notes are welcome.</h3>
            <HandwritingSnippet />
          </article>

          <article className="reveal-soft rounded-[20px] border-2 border-border/80 bg-card p-6 shadow-[0_4px_0_hsl(var(--border)/.55)] transition-transform duration-300 hover:-translate-y-1 sm:p-7 lg:col-span-4">
            <div className="flex items-center gap-2 text-primary">
              <Flame className="size-4" strokeWidth={1.8} />
              <span className="font-mono text-[9px] uppercase tracking-[0.16em]">A human pace</span>
            </div>
            <h3 className="mt-3 font-display text-[27px] leading-[1.03] tracking-[-0.03em]">A reason to stop, not just another streak to feed.</h3>
            <EnergyMeter />
          </article>
        </div>

        <div className="mt-4 grid gap-3 rounded-[18px] border border-border/80 bg-secondary/30 p-4 sm:grid-cols-3 sm:p-5">
          <p className="inline-flex items-center gap-2 text-[12px] text-foreground/75">
            <ShieldCheck className="size-4 shrink-0 text-primary" /> Private documents bucket
          </p>
          <p className="inline-flex items-center gap-2 text-[12px] text-foreground/75">
            <Smartphone className="size-4 shrink-0 text-primary" /> Installs from the browser
          </p>
          <p className="inline-flex items-center gap-2 text-[12px] text-foreground/75">
            <Gem className="size-4 shrink-0 text-accent" /> Free to start, no card
          </p>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  A real, labelled sample quiz                                               */
/* -------------------------------------------------------------------------- */

const SAMPLE_QUESTIONS = [
  {
    prompt: 'When does spaced repetition ask you to review something you just learned?',
    options: [
      'Only once, the night before the exam',
      'Again after a short delay, then at growing intervals',
      'Every day forever at exactly the same time',
      'Only when you happen to feel like it',
    ],
    correctIndex: 1,
    explanation:
      'Spacing reviews out makes recall feel harder, and that effort is what strengthens the memory. If you miss something, the next review comes back sooner.',
  },
  {
    prompt: 'Which activity is active recall?',
    options: [
      'Rereading a highlighted page',
      'Copying your notes out neatly again',
      'Answering a question from memory',
      'Listening to the same lecture twice',
    ],
    correctIndex: 2,
    explanation:
      'Active recall means retrieving an answer without looking. Rereading and copying feel productive because they are familiar, but they test recognition rather than memory.',
  },
] as const;

function SampleQuiz() {
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [finished, setFinished] = useState(false);
  const [burst, setBurst] = useState(0);
  const question = SAMPLE_QUESTIONS[questionIndex];
  const answered = selected !== null;
  const selectedCorrect = selected === question.correctIndex;

  const choose = (index: number) => {
    if (answered) return;
    setSelected(index);
    if (index === question.correctIndex) {
      setCorrectCount((value) => value + 1);
      setBurst((value) => value + 1);
    }
  };

  const next = () => {
    if (questionIndex === SAMPLE_QUESTIONS.length - 1) {
      setFinished(true);
      return;
    }
    setQuestionIndex((value) => value + 1);
    setSelected(null);
  };

  const restart = () => {
    setQuestionIndex(0);
    setSelected(null);
    setCorrectCount(0);
    setFinished(false);
    setBurst(0);
  };

  const pandaPose = finished ? 'celebration' : answered ? (selectedCorrect ? 'lightbulb' : 'tired') : 'study';
  const pandaKey = `${finished ? 'done' : questionIndex}-${answered ? (selectedCorrect ? 'right' : 'wrong') : 'idle'}`;
  const pandaLine = finished
    ? correctCount === SAMPLE_QUESTIONS.length
      ? 'Flawless. Pippin is celebrating.'
      : 'Every miss just booked a future review.'
    : answered
      ? selectedCorrect
        ? 'That is it — the idea stuck.'
        : 'Not quite. Now you know what to review.'
      : 'Pippin is waiting for your pick.';

  return (
    <section id="sample-quiz" className="scroll-mt-24 bg-sidebar text-sidebar-foreground">
      <div className="mx-auto grid w-full max-w-[1180px] gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[.85fr_1.15fr] lg:items-center">
        <div>
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-sidebar-border bg-sidebar-accent/45 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-sidebar-primary">
            <Sparkles className="size-3" /> Try before you sign up
          </p>
          <h2 className="font-display text-[clamp(2.3rem,4.7vw,3.8rem)] leading-[.97] tracking-[-0.045em]">
            A quiz that
            <br />
            <em className="text-sidebar-primary">explains itself.</em>
          </h2>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-sidebar-foreground/65">
            This is a hand-written sample, not a quiz generated from your notes. Pick an answer and you will see the
            same kind of feedback a real Memorisle quiz gives you after every question.
          </p>
          <ul className="mt-6 space-y-3 text-[13px] text-sidebar-foreground/75">
            {[
              'No account needed for this sample',
              'Wrong answers get an explanation, not a red X and silence',
              'Your own quizzes stay tied to your own notes',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-sidebar-primary text-sidebar-primary-foreground">
                  <Check className="size-2.5" strokeWidth={3} />
                </span>
                {item}
              </li>
            ))}
          </ul>
          <div className="mt-8 hidden items-end gap-3 lg:flex">
            <RedPanda key={pandaKey} pose={pandaPose} className="h-24 w-auto" />
            <p className="mb-2 max-w-[20ch] font-mono text-[9px] uppercase leading-relaxed tracking-[0.12em] text-sidebar-foreground/45">
              {pandaLine}
            </p>
          </div>
        </div>

        <div
          className="relative overflow-hidden rounded-[26px] border-2 border-sidebar-border/70 bg-background p-5 text-foreground shadow-[0_9px_0_rgba(0,0,0,.22),0_30px_80px_-44px_rgba(0,0,0,.55)] sm:p-7"
          data-testid="sample-quiz"
        >
          {burst > 0 && selectedCorrect && <Confetti key={`burst-${burst}`} pieces={18} />}
          {finished ? (
            <div className="pop-in relative z-10 min-h-[390px]">
              {correctCount === SAMPLE_QUESTIONS.length && <Confetti key="perfect-sample" pieces={26} />}
              <p className="field-label">Sample complete</p>
              <h3 className="mt-3 font-display text-[36px] leading-[1.02] tracking-[-0.04em]">
                You got {correctCount} of {SAMPLE_QUESTIONS.length}.
              </h3>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
                The loop is simple: retrieve, check, come back later. Your own notes make it personal.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  to="/login"
                  className="btn-pop px-5 py-3 text-sm font-semibold"
                >
                  Start your own map <ArrowRight className="btn-pop-arrow size-4" />
                </Link>
                <button
                  type="button"
                  onClick={restart}
                  className="inline-flex items-center gap-2 rounded-full border-2 border-border px-5 py-3 text-sm font-semibold text-foreground/75 transition-colors hover:border-primary/50 hover:bg-secondary/40"
                >
                  Try again
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <span className="field-label">Sample quiz · {questionIndex + 1} of {SAMPLE_QUESTIONS.length}</span>
                <span className="rounded-full border border-border/80 px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] text-muted-foreground">
                  Not your notes
                </span>
              </div>
              <div className="mt-4 flex gap-1.5" aria-hidden>
                {SAMPLE_QUESTIONS.map((_, index) => (
                  <span
                    key={index}
                    className={`h-1.5 flex-1 rounded-full ${index <= questionIndex ? 'bg-primary' : 'bg-muted'}`}
                  />
                ))}
              </div>

              <h3 className="mt-6 max-w-[34ch] font-display text-[clamp(1.65rem,3.2vw,2.25rem)] leading-[1.05] tracking-[-0.03em]">
                {question.prompt}
              </h3>

              <div className="mt-6 space-y-2.5">
                {question.options.map((option, index) => {
                  const isSelected = selected === index;
                  const isCorrect = index === question.correctIndex;
                  let stateClass = 'border-border/80 hover:border-primary/45 hover:bg-secondary/25';
                  if (answered && isCorrect) stateClass = 'border-primary/50 bg-primary/10 text-primary';
                  else if (answered && isSelected && !isCorrect) stateClass = 'border-accent/50 bg-accent/10 text-accent';
                  else if (answered) stateClass = 'border-border/60 text-muted-foreground';
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => choose(index)}
                      disabled={answered}
                      aria-pressed={isSelected}
                      data-testid={`sample-option-${index}`}
                      className={`flex w-full items-start gap-3 rounded-[13px] border-2 p-3.5 text-left text-[13px] leading-snug transition-all duration-200 active:scale-[.99] disabled:cursor-default ${stateClass}`}
                    >
                      <span
                        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border font-mono text-[9px] ${
                          answered && isCorrect
                            ? 'border-primary bg-primary text-primary-foreground'
                            : answered && isSelected
                              ? 'border-accent bg-accent text-accent-foreground'
                              : 'border-border text-muted-foreground'
                        }`}
                      >
                        {answered && isCorrect ? <Check className="size-3" strokeWidth={3} /> : answered && isSelected ? <X className="size-3" strokeWidth={3} /> : String.fromCharCode(65 + index)}
                      </span>
                      <span>{option}</span>
                    </button>
                  );
                })}
              </div>

              <div aria-live="polite">
                {answered && (
                  <div className="pop-in relative mt-5 rounded-[14px] border border-border/80 bg-card p-4">
                    <p className={`text-[12px] font-semibold ${selectedCorrect ? 'text-primary' : 'text-accent'}`}>
                      {selectedCorrect ? 'That is it.' : 'Not quite - here is the idea.'}
                    </p>
                    <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground">{question.explanation}</p>
                    <button
                      type="button"
                      onClick={next}
                      data-testid="sample-next"
                      className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary transition-colors hover:text-accent"
                    >
                      {questionIndex === SAMPLE_QUESTIONS.length - 1 ? 'See your result' : 'Next question'}
                      <ArrowRight className="size-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {!answered && (
                <p className="mt-5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground/70">
                  Pick one to reveal the explanation
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  FAQ                                                                        */
/* -------------------------------------------------------------------------- */

function Faq() {
  return (
    <section id="faq" className="scroll-mt-24 border-b border-border/70">
      <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[.75fr_1.25fr] lg:gap-16">
        <div className="reveal">
          <SectionHeading
            eyebrow="Straight answers"
            title={
              <>
                The things
                <br />
                students <em className="text-primary">ask.</em>
              </>
            }
            copy="If something is not here, the honest answer is probably in the privacy page or inside the app."
          />
          <Link
            to="/login"
            className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-primary transition-colors hover:text-accent"
          >
            See it with your own notes <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="space-y-3">
          {LANDING_FAQS.map((item) => (
            <details
              key={item.question}
              className="reveal-soft group rounded-[16px] border-2 border-border/80 bg-card p-5 transition-colors open:border-primary/40 open:bg-card hover:border-primary/40"
            >
              <summary className="flex cursor-pointer list-none items-start justify-between gap-4 text-left">
                <span className="text-[14px] font-semibold leading-snug">{item.question}</span>
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border border-border text-lg leading-none text-primary transition-transform duration-200 group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-[65ch] text-[13px] leading-relaxed text-muted-foreground">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Final call                                                                 */
/* -------------------------------------------------------------------------- */

function FinalCall() {
  const [replaySignal, setReplaySignal] = useState(0);
  return (
    <section className="px-5 py-16 sm:px-8 sm:py-20">
      <div className="reveal relative mx-auto w-full max-w-[1180px] overflow-hidden rounded-[32px] border-2 border-primary bg-primary px-6 py-12 text-primary-foreground shadow-[0_8px_0_rgba(34,47,42,.2)] sm:px-12 sm:py-16">
        <div className="atlas-grid pointer-events-none absolute inset-0 opacity-[.16]" aria-hidden />
        <div className="relative grid items-center gap-10 lg:grid-cols-[1.1fr_.9fr]">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary-foreground/55">One page is enough to start</p>
            <h2 className="mt-4 max-w-[15ch] font-display text-[clamp(2.6rem,5.6vw,4.7rem)] leading-[.92] tracking-[-0.05em]">
              Bring the notes.
              <br />
              We will draw the <em className="text-sidebar-primary">map.</em>
            </h2>
            <p className="mt-5 max-w-md text-sm leading-relaxed text-primary-foreground/70">
              Upload a PDF or a photo, check the transcript, and take your first island for a walk. Free to start, and
              your notes stay yours.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link
                to="/login"
                className="btn-pop btn-pop-cream px-6 py-3.5 text-sm font-semibold"
              >
                Start studying free <ArrowRight className="btn-pop-arrow size-4" />
              </Link>
              <Link to="/login" className="text-sm font-semibold text-primary-foreground/70 underline-offset-4 transition-colors hover:text-primary-foreground hover:underline">
                I already have a map
              </Link>
            </div>
          </div>

          <div className="relative mx-auto flex min-h-[250px] w-full max-w-[360px] items-end justify-center">
            <div className="absolute inset-x-4 bottom-2 h-24 rounded-[50%] bg-primary-foreground/10 blur-2xl" aria-hidden />
            <div className="absolute bottom-10 left-0 hidden w-[150px] sm:block">
              <IslandScene theme="autumn" showStars={false} className="h-[120px] w-full rounded-[16px]" />
            </div>
            <div className="absolute bottom-3 right-0 hidden w-[170px] sm:block">
              <IslandScene theme="crystal" showStars={false} className="h-[135px] w-full rounded-[16px]" />
            </div>
            <button
              type="button"
              onClick={() => setReplaySignal((value) => value + 1)}
              aria-label="Replay Pippin's celebration"
              data-testid="button-replay-landing-pippin"
              className="relative z-10 cursor-pointer rounded-[24px] bg-transparent p-0 pb-6 text-inherit focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-foreground/40"
            >
              <RedPanda
                pose="celebration"
                replayEveryMs={5000}
                replaySignal={replaySignal}
                className="h-[190px] w-auto drop-shadow-[0_18px_25px_rgba(0,0,0,.22)]"
              />
            </button>
            <div className="absolute right-2 top-2 hidden rotate-2 rounded-[10px] border border-primary-foreground/20 bg-primary-foreground/10 px-3 py-2 sm:block">
              <p className="font-mono text-[8px] uppercase tracking-[0.12em] text-primary-foreground/60">Next stop</p>
              <p className="mt-0.5 text-[12px] font-semibold">Your first island</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                       */
/* -------------------------------------------------------------------------- */

const TICKER_ITEMS: { label: string; Icon: LucideIcon }[] = [
  { label: 'PDF or photo notes', Icon: UploadCloud },
  { label: 'Editable transcript', Icon: ScanText },
  { label: '10-question zones', Icon: Sparkles },
  { label: '1 · 3 · 7 day reviews', Icon: CalendarCheck2 },
  { label: 'A panda study guide', Icon: Compass },
  { label: 'Private notes bucket', Icon: ShieldCheck },
  { label: 'Free to start', Icon: Check },
];

export default function LandingPage() {
  return (
    <>
      <section className="relative overflow-hidden border-b border-border/70">
        <div className="atlas-grid atlas-fade pointer-events-none absolute inset-0 opacity-60" aria-hidden />
        <div className="relative mx-auto grid w-full max-w-[1180px] items-center gap-14 px-5 pb-16 pt-12 sm:px-8 sm:pt-16 lg:grid-cols-[1.02fr_.98fr] lg:gap-10 lg:pb-24 lg:pt-20">
          <div className="max-w-[640px]">
            <p className="inline-flex -rotate-2 items-center gap-2 rounded-full border-2 border-foreground/75 bg-card px-3.5 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-foreground shadow-[0_3px_0_hsl(var(--foreground))]">
              <Compass className="wiggle-soft size-3.5 text-accent" /> A field guide for your notes
            </p>

            <h1 className="mt-5 font-display text-[clamp(3.2rem,7.2vw,5.9rem)] leading-[.86] tracking-[-0.055em]">
              Stop rereading.
              <br />
              Start <em className="relative text-primary">exploring
                <svg viewBox="0 0 240 14" className="absolute -bottom-2 left-0 h-[10px] w-full text-accent" aria-hidden fill="none">
                  <path d="M3 10 C 46 2 116 2 168 6 C 196 8 220 9 237 6" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity=".55" />
                </svg>
              </em>
              <br />
              your notes.
            </h1>

            <p className="mt-7 max-w-[54ch] text-[15px] leading-relaxed text-muted-foreground sm:text-base">
              Turn a PDF or a photo of your handwriting into a map of small, quiz-sized islands. Memorisle quizzes each
              stop and brings it back on review day, so you spend less time rereading and more time remembering.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link
                to="/login"
                data-testid="link-hero-start"
                className="btn-pop px-6 py-3.5 text-sm font-semibold"
              >
                Start studying free <ArrowRight className="btn-pop-arrow size-4" />
              </Link>
              <a
                href="#how-it-works"
                className="group inline-flex items-center gap-2 rounded-full px-2 py-2 text-sm font-semibold text-foreground/75 transition-colors hover:text-foreground"
              >
                See how it works <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </a>
            </div>

            <p className="mt-5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground/80">
              Free to start · one email code, no password · no card
            </p>

            <dl className="mt-9 grid max-w-lg grid-cols-3 gap-4 border-t border-border/80 pt-5">
              <div>
                <dt className="font-display text-[28px] leading-none tracking-[-0.03em]">10</dt>
                <dd className="mt-1.5 font-mono text-[8px] uppercase leading-relaxed tracking-[0.12em] text-muted-foreground">
                  questions per zone
                </dd>
              </div>
              <div>
                <dt className="font-display text-[28px] leading-none tracking-[-0.03em]">1 · 3 · 7</dt>
                <dd className="mt-1.5 font-mono text-[8px] uppercase leading-relaxed tracking-[0.12em] text-muted-foreground">
                  day review rhythm
                </dd>
              </div>
              <div>
                <dt className="font-display text-[28px] leading-none tracking-[-0.03em]">Private</dt>
                <dd className="mt-1.5 font-mono text-[8px] uppercase leading-relaxed tracking-[0.12em] text-muted-foreground">
                  notes bucket
                </dd>
              </div>
            </dl>
          </div>

          <ExampleMap />
        </div>
      </section>

      <div className="ticker overflow-hidden border-b border-border/70 bg-primary text-primary-foreground">
        <p className="sr-only">
          PDF or photo notes, editable transcript, island trail, ten-question quizzes, spaced reviews, private notes
          bucket, free to start.
        </p>
        <div className="ticker-track flex w-max items-center py-3.5" aria-hidden>
          {[0, 1].map((copy) => (
            <div key={copy} className="flex shrink-0 items-center">
              {TICKER_ITEMS.map(({ label, Icon }) => (
                <span
                  key={`${copy}-${label}`}
                  className="inline-flex items-center gap-3 whitespace-nowrap px-5 font-mono text-[9px] uppercase tracking-[0.18em] sm:text-[10px]"
                >
                  <Icon className="size-3.5 text-secondary" aria-hidden />
                  {label}
                  <span className="ml-4 text-secondary" aria-hidden>
                    ✦
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <HowItWorks />
      <WhyItSticks />
      <SampleQuiz />
      <Faq />
      <FinalCall />
    </>
  );
}

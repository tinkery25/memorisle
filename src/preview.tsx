import { BrowserRouter } from 'react-router-dom';
import { createRoot } from 'react-dom/client';
import type { Island, Zone } from '@/lib/types';
import { IslandArchipelago } from '@/components/island-archipelago';
import { IslandScene, StarRow } from '@/components/island-art';
import { ZoneTrail } from '@/components/zone-trail';
import { RedPanda } from '@/components/red-panda';
import { themeForIndex, themePalette, starsForProgress } from '@/lib/island-theme';
import '@/index.css';

const islands: Island[] = [
  {
    id: 'a1',
    title: 'Cellular respiration',
    fileType: 'pdf',
    extractedText: null,
    extractedTextConfidence: null,
    textReviewed: true,
    totalZones: 8,
    masteredZones: 5,
    progressPercentage: 62,
    createdAt: '2026-01-01',
    nextReviewDue: '2026-12-05',
  },
  {
    id: 'a2',
    title: 'Constitutional law — judicial review',
    fileType: 'handwritten',
    extractedText: null,
    extractedTextConfidence: null,
    textReviewed: true,
    totalZones: 6,
    masteredZones: 2,
    progressPercentage: 34,
    createdAt: '2026-01-02',
    nextReviewDue: null,
  },
  {
    id: 'a3',
    title: 'Pharmacology: autonomic drugs',
    fileType: 'pdf',
    extractedText: null,
    extractedTextConfidence: null,
    textReviewed: true,
    totalZones: 10,
    masteredZones: 0,
    progressPercentage: 0,
    createdAt: '2026-01-03',
    nextReviewDue: null,
  },
  {
    id: 'a4',
    title: 'Network security fundamentals',
    fileType: 'image',
    extractedText: null,
    extractedTextConfidence: null,
    textReviewed: true,
    totalZones: 7,
    masteredZones: 7,
    progressPercentage: 100,
    createdAt: '2026-01-04',
    nextReviewDue: '2026-12-08',
  },
];

const statuses: Zone['status'][] = ['mastered', 'mastered', 'review_due', 'in_progress', 'available', 'locked', 'locked', 'locked'];
const zones: Zone[] = statuses.map((status, index) => ({
  id: `z${index + 1}`,
  islandId: 'a1',
  zoneOrder: index + 1,
  title: ['The mitochondrion', 'Glycolysis', 'The Krebs cycle', 'Electron transport', 'Fermentation', 'ATP accounting', 'Regulation', 'Exam synthesis'][index],
  chunkText: '',
  status,
  unlockThreshold: 70,
  masteryScore: status === 'mastered' ? 92 : status === 'review_due' ? 78 : status === 'in_progress' ? 41 : status === 'available' ? 0 : 0,
  nextReviewDate: status === 'review_due' ? '2026-12-05' : null,
}));

function DetailHero() {
  const theme = themeForIndex(0);
  const palette = themePalette(theme);
  const stars = starsForProgress(5, 8);
  return (
    <div>
      <section className="relative overflow-hidden rounded-[2.5rem] border border-border/60 bg-card">
        <div className="grid lg:grid-cols-[1.04fr_.96fr]">
          <div className="p-6 sm:p-10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-primary/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">Study island</span>
              <span className="rounded-full bg-muted px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">pdf</span>
              <span className="rounded-full bg-secondary/45 px-3 py-1 text-[10px] font-semibold text-secondary-foreground">{palette.label}</span>
            </div>
            <h1 className="mt-5 max-w-2xl font-display text-5xl leading-[.94] tracking-[-0.05em] sm:text-6xl">Cellular respiration</h1>
            <p className="mt-5 max-w-lg text-sm leading-relaxed text-muted-foreground">A trail of 8 zones, shaped from the notes you brought with you.</p>
            <div className="mt-9 max-w-md">
              <div className="flex items-end justify-between">
                <div className="flex items-end gap-2"><span className="font-display text-4xl leading-none">62%</span><span className="pb-1 text-sm text-muted-foreground">explored</span></div>
                <StarRow value={stars} size={19} />
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: '62%' }} /></div>
              <p className="mt-2 text-xs text-muted-foreground">5 of 8 zones feel familiar</p>
            </div>
          </div>
          <div className="relative min-h-[290px] lg:min-h-[460px]">
            <IslandScene theme={theme} stars={stars} fit="slice" className="absolute inset-0 h-full w-full" />
            <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-28 bg-gradient-to-r from-card to-transparent lg:block" />
          </div>
        </div>
      </section>
      <div className="mt-10">
        <ZoneTrail zones={zones} theme={theme} />
      </div>
    </div>
  );
}

export default function Preview() {  return (
    <BrowserRouter>
      <div className="min-h-screen bg-background px-5 py-10 sm:px-10">
        <div className="mx-auto max-w-[1180px] space-y-16">
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Design lab</p>
            <h1 className="mb-8 font-display text-5xl tracking-tight">The Quiet Archipelago</h1>
            <div className="mb-8 flex flex-wrap items-end gap-6 rounded-[18px] border border-border bg-card p-6">
              {(['welcome', 'explorer', 'study', 'streak', 'celebration', 'lightbulb', 'encourage', 'tired'] as const).map((pose) => (
                <div key={pose} className="flex flex-col items-center gap-2">
                  <RedPanda pose={pose} className="h-36 w-auto" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">{pose}</span>
                  <div className="flex items-end gap-2">
                    <RedPanda pose={pose} className="h-12 w-auto" />
                    <RedPanda pose={pose} className="h-8 w-auto" />
                    <RedPanda pose={pose} className="h-5 w-auto" />
                  </div>
                </div>
              ))}
            </div>
            <IslandArchipelago islands={islands} />
          </div>
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Island detail</p>
            <h2 className="mb-8 font-display text-4xl tracking-tight">Zone trail</h2>
            <DetailHero />
          </div>
        </div>
      </div>
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')!).render(<Preview />);


import { ArrowLeft, ArrowRight, Check, FileText, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getGetIslandQueryKey, useGenerateIslandZones, useGetIsland, useUpdateIsland } from '@/hooks/use-memorisle';
import { useQueryClient } from '@tanstack/react-query';
import { ForgeActionButton, useForgePhase } from '@/components/forge-action-button';
import { AppShell, PageFrame } from '@/components/memorisle-shell';
import { ErrorState, LoadingState, errorMessage } from '@/components/states';

export default function ReviewPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const island = useGetIsland(id);
  const updateIsland = useUpdateIsland();
  const generateZones = useGenerateIslandZones();
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [zoneError, setZoneError] = useState('');
  const forge = useForgePhase(900);
  useEffect(() => { if (island.data) { setTitle(island.data.title); setText(island.data.extractedText ?? ''); } }, [island.data]);
  if (island.isLoading) return <AppShell><PageFrame><LoadingState label="Reading your notes…" /></PageFrame></AppShell>;
  if (island.isError || !island.data) return <AppShell><PageFrame><ErrorState detail={errorMessage(island.error)} onRetry={() => island.refetch()} /></PageFrame></AppShell>;
  const startZones = () => {
    setZoneError('');
    forge.begin();
    generateZones.mutate({ islandId: id }, {
      onSuccess: () => {
        forge.succeed();
        window.setTimeout(() => navigate(`/app/islands/${id}`), 620);
      },
      onError: (error) => {
        forge.fail();
        setZoneError(errorMessage(error) || 'The map could not be generated. Please try again.');
      },
    });
  };
  const saveAndGenerate = () => {
    setZoneError('');
    forge.begin();
    updateIsland.mutate({ islandId: id, data: { title: title.trim() || island.data.title, extractedText: text, textReviewed: true } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetIslandQueryKey(id) });
        startZones();
      },
      onError: (error) => {
        forge.fail();
        setZoneError(errorMessage(error) || 'Your notes could not be saved. Please try again.');
      },
    });
  };
   const confidence = island.data.extractedTextConfidence ?? 1;
   const lowConfidence = confidence < 0.8;
   const reviewedWords = island.data.extractedTextWords ?? [];
   return <AppShell><PageFrame className="max-w-[1080px]"><div className="mb-10 flex items-center justify-between"><button type="button" onClick={() => navigate('/app')} data-testid="button-review-back" className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground"><ArrowLeft className="size-4" /> Overview</button><span className="font-mono text-[11px] text-muted-foreground">STEP 01 / 02</span></div><div className="mb-10 max-w-2xl"><p className="mb-3 field-label text-accent">Review your material</p><h1 className="font-display text-5xl leading-[.95] tracking-[-0.04em] sm:text-6xl">Make sure the<br /><em className="text-primary">signal is clear.</em></h1><p className="mt-5 text-sm leading-relaxed text-muted-foreground">We found the shape of your notes. Give them a quick read before we place the zones.</p></div><div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]"><div className="min-w-0 rounded-[14px] border border-border/80 bg-card p-6 sm:p-8"><div className="mb-8 flex items-center gap-3 border-b border-border/70 pb-5"><span className="grid size-10 place-items-center rounded-xl bg-secondary/45 text-primary"><FileText className="size-5" /></span><div><p className="text-sm font-semibold">{island.data.fileType.toUpperCase()} notes</p><p className={`text-xs ${lowConfidence ? 'text-amber-700' : 'text-muted-foreground'}`}>{Math.round(confidence * 100)}% extraction confidence{lowConfidence ? ' · review highlighted words' : ''}</p></div><span className="ml-auto grid size-7 place-items-center rounded-full bg-secondary/40 text-primary"><Check className="size-4" /></span></div>{lowConfidence && <div className="mb-6 rounded-2xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">Some handwriting was uncertain. Words with lower confidence are highlighted below; edit the text before generating your zones.</div>}{reviewedWords.length ? <div className="mb-6 rounded-2xl border border-border/70 bg-background/70 p-4"><p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">OCR confidence preview</p><p className="text-sm leading-8 [overflow-wrap:anywhere]">{reviewedWords.map((word, index) => <span key={`${word.word}-${index}`} className="inline-block"><span className={`rounded px-1 py-0.5 ${word.confidence < 0.65 ? 'bg-red-200/80 text-red-900' : word.confidence < 0.82 ? 'bg-amber-200/80 text-amber-900' : ''}`}>{word.word}</span>{index < reviewedWords.length - 1 ? ' ' : ''}</span>)}</p></div> : null}<label htmlFor="review-title" className="mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Island name</label><input id="review-title" data-testid="input-review-title" data-text-size value={title} onChange={(event) => setTitle(event.target.value)} className="mb-7 w-full border-b border-border bg-transparent py-2 text-lg font-semibold outline-none focus:border-primary" /><label htmlFor="review-text" className="mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Extracted text · editable</label><textarea id="review-text" data-testid="textarea-review-text" value={text} onChange={(event) => setText(event.target.value)} className="block min-h-[320px] w-full max-w-full resize-y rounded-2xl border border-border bg-background/70 p-4 text-sm leading-relaxed outline-none transition-colors focus:border-primary" /><div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><span className="text-xs text-muted-foreground">{text.length.toLocaleString()} characters</span><ForgeActionButton type="button" phase={forge.phase} onClick={saveAndGenerate} testId="button-generate-zones" tone="primary" fullWidth={false} className="w-full sm:w-auto" workingLabel="Mapping your zones" doneLabel="Zones ready" idle={<>Generate my zones <ArrowRight className="size-4" /></>} />{zoneError && <div data-testid="text-zone-error" className="mt-4 rounded-2xl border border-destructive/25 bg-destructive/5 p-4 text-xs leading-relaxed text-destructive"><p className="break-words">{zoneError}</p><button type="button" onClick={startZones} data-testid="button-retry-zones" className="mt-3 rounded-full border border-destructive/40 px-3 py-1.5 font-semibold">Try again</button></div>}</div></div><aside className="h-fit min-w-0 rounded-3xl bg-secondary/35 p-6"><Sparkles className="mb-8 size-5 text-primary" /><h2 className="mb-2 font-display text-3xl leading-none">A map, not a test.</h2><p className="text-sm leading-relaxed text-foreground/65">Each zone will hold one idea from your notes. You’ll unlock the next one as the last one settles in.</p></aside></div></PageFrame></AppShell>;
}
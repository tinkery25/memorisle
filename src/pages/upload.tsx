import { ArrowLeft, ArrowRight, FileImage, FileText, UploadCloud } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCreateIsland } from '@/hooks/use-memorisle';
import { ForgeActionButton, useForgePhase } from '@/components/forge-action-button';
import { AppShell, PageFrame } from '@/components/memorisle-shell';
import { errorMessage } from '@/components/states';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { extractPdfText, transcribeHandwritten, transcribeImage } from '@/lib/api';
import { extractPdfTextFromFile, renderPdfPagesToImages } from '@/lib/pdf';
import {
  IMAGE_ACCEPT,
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  MAX_PDF,
  MAX_PDF_BYTES,
  PDF_ACCEPT,
  detectStudyFile,
  formatMegabytes,
} from '@/lib/uploads';

const PDF_DETAILS = [
  ['Format', 'PDF only'],
  ['Files', '1 per island'],
  ['Limit', '50 MB'],
] as const;

const IMAGE_DETAILS = [
  ['Format', 'JPEG · PNG · WebP'],
  ['Photos', `Up to ${MAX_IMAGES}`],
  ['Limit', '5 MB each'],
] as const;

export default function UploadPage() {
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const createIsland = useCreateIsland();
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [fileType, setFileType] = useState<'pdf' | 'image'>('image');
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const forge = useForgePhase(900);

  const chooseType = (next: 'pdf' | 'image') => {
    if (next === fileType) return;
    setFileType(next);
    setFiles([]);
    setError('');
    setStatus('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleFiles = async (list: FileList | null) => {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    setError('');
    setStatus('');

    try {
      if (fileType === 'pdf') {
        if (picked.length > MAX_PDF) {
          setError('One PDF at a time. Split a large document, or add another island afterwards.');
          return;
        }
        const pdf = picked[0];
        const detected = await detectStudyFile(pdf);
        if (!detected || detected.kind !== 'pdf') {
          setError('That file is not a valid PDF. Choose a PDF, or switch to Images for photos.');
          return;
        }
        if (pdf.size > MAX_PDF_BYTES) {
          setError(
            `That PDF is ${formatMegabytes(pdf.size)}. The limit is ${formatMegabytes(MAX_PDF_BYTES)}.`,
          );
          return;
        }
        setFiles([pdf]);
        if (!title) setTitle(pdf.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '));
        return;
      }

      if (picked.length > MAX_IMAGES) {
        setError(`That is ${picked.length} images. Choose up to ${MAX_IMAGES} at a time.`);
        return;
      }

      const detected = await Promise.all(picked.map((file) => detectStudyFile(file)));
      if (detected.some((entry) => entry?.kind !== 'image')) {
        setError('Use JPEG, PNG, WebP or HEIC photos. Switch to PDF for documents.');
        return;
      }
      const oversized = picked.find((file) => file.size > MAX_IMAGE_BYTES);
      if (oversized) {
        setError(
          `${oversized.name} is ${formatMegabytes(oversized.size)}. Each photo must be under ${formatMegabytes(MAX_IMAGE_BYTES)}.`,
        );
        return;
      }

      setFiles(picked);
      if (!title) setTitle(picked[0].name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '));
    } catch {
      setError('That file could not be read. Try choosing it again.');
    }
  };

  const uploadFile = async (file: File, label: string, mime: string) => {
    if (!supabase || !user) throw new Error('Sign in before uploading your notes.');
    setStatus(label);
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-');
    const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage.from('documents').upload(path, file, {
      contentType: mime,
      upsert: false,
    });
    if (uploadError) throw uploadError;
    return path;
  };

  /**
   * Scanned PDFs with no text layer are read page by page. Rendering them to
   * images first means large scans and models that reject inline PDFs still
   * work, using the same transcription path as photo uploads.
   */
  const readScannedPdf = async (file: File) => {
    const pageImages = await renderPdfPagesToImages(file, (page, total) =>
      setStatus(`Preparing scanned page ${page} of ${total}…`),
    );
    const pages: string[] = [];
    const words: { word: string; confidence: number }[] = [];
    let confidenceTotal = 0;
    for (let index = 0; index < pageImages.length; index += 1) {
      setStatus(`Reading scanned page ${index + 1} of ${pageImages.length}…`);
      const page = await transcribeImage(pageImages[index], 'image/jpeg');
      pages.push(pageImages.length > 1 ? `--- Page ${index + 1} ---\n${page.extractedText}` : page.extractedText);
      words.push(...(page.words ?? []));
      confidenceTotal += page.confidence;
    }
    return {
      extractedText: pages.join('\n\n'),
      confidence: pageImages.length ? confidenceTotal / pageImages.length : 0,
      words: words.length ? words : undefined,
    };
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) { setError('Give this island a name first.'); return; }
    if (!files.length) { setError('Choose a source document first.'); return; }
    setError('');
    setStatus('');
    forge.begin();

    try {
      const types = await Promise.all(files.map((file) => detectStudyFile(file)));
      if (types.some((entry) => !entry)) throw new Error('That file type is not supported.');

      const uploaded: string[] = [];
      for (const [index, file] of files.entries()) {
        const label = files.length > 1 ? `Uploading page ${index + 1} of ${files.length}…` : 'Uploading your document…';
        uploaded.push(await uploadFile(file, label, types[index]?.mime ?? 'application/octet-stream'));
      }

      let extractedText = '';
      let confidence = 1;
      let extractedWords: { word: string; confidence: number }[] | undefined;

      if (fileType === 'pdf') {
        setStatus('Reading the PDF…');
        const local = await extractPdfTextFromFile(files[0]);
        if (local.text.trim().length >= 200) {
          extractedText = local.text;
          confidence = 1;
        } else if (files[0].size > 8 * 1024 * 1024) {
          // Too large to send in one vision request: render the pages instead.
          const scanned = await readScannedPdf(files[0]);
          extractedText = scanned.extractedText;
          confidence = scanned.confidence;
          extractedWords = scanned.words;
        } else {
          // Scanned PDF: no text layer, so ask the vision model to read it.
          setStatus('No text layer found. Reading the pages with AI…');
          try {
            const extraction = await extractPdfText(uploaded[0]);
            extractedText = extraction.extractedText;
            confidence = extraction.confidence;
          } catch {
            // If the whole-PDF request fails (model or size limits), fall back
            // to page images, which use the same path as photo uploads.
            const scanned = await readScannedPdf(files[0]);
            extractedText = scanned.extractedText;
            confidence = scanned.confidence;
            extractedWords = scanned.words;
          }
        }
      } else {
        const pages: string[] = [];
        const words: { word: string; confidence: number }[] = [];
        let confidenceTotal = 0;
        for (const [index, file] of files.entries()) {
          setStatus(files.length > 1 ? `Reading page ${index + 1} of ${files.length}…` : 'Transcribing your notes…');
          const page = await transcribeHandwritten(uploaded[index], types[index]?.mime ?? 'image/jpeg');
          pages.push(files.length > 1 ? `--- Page ${index + 1} ---\n${page.extractedText}` : page.extractedText);
          words.push(...(page.words ?? []));
          confidenceTotal += page.confidence;
        }
        extractedText = pages.join('\n\n');
        confidence = files.length ? confidenceTotal / files.length : 0;
        extractedWords = words;
      }

      setStatus('Building your island…');
      createIsland.mutate({
        data: {
          title: title.trim(),
          fileType: fileType === 'pdf' ? 'pdf' : 'handwritten',
          fileUrl: uploaded[0],
          extractedText,
          extractedTextConfidence: confidence,
          extractedTextWords: extractedWords,
        },
      }, {
        onSuccess: (island) => {
          forge.succeed();
          window.setTimeout(() => navigate(`/app/review/${island.id}`), 620);
        },
        onError: (mutationError) => {
          setStatus('');
          forge.fail();
          const detail = errorMessage(mutationError);
          setError(detail ? `We could not create that island: ${detail}` : 'We could not create that island. Please try again.');
        },
      });
    } catch (error) {
      setStatus('');
      forge.fail();
      const detail = errorMessage(error);
      const protectedPdf = /password/i.test(detail);
      const brokenPdf = /invalid pdf|structure|bad xref|format/i.test(detail);
      const readerBusy = /high demand|overloaded|temporarily|\(503\)|\(429\)/i.test(detail);
      setError(
        protectedPdf
          ? 'That PDF is password-protected. Remove the password, or upload its pages as photos.'
          : brokenPdf
            ? 'That PDF could not be opened. Re-export it, or upload its pages as photos.'
            : readerBusy
              ? 'The reading service is busy right now. Your file is still selected — try again in a moment.'
              : detail
                ? `We could not read that document: ${detail}`
                : 'We could not upload that document. Please try again.',
      );
    }
  };

  const pageCount = files.length;
  const multiple = pageCount > 1;
  const fileSummary = pageCount === 0
    ? (fileType === 'pdf' ? 'Choose a PDF' : 'Choose photos')
    : pageCount === 1
      ? files[0].name
      : `${pageCount} pages selected`;
  const emptyHint = fileType === 'pdf'
    ? 'A typed PDF or a scan — one document at a time'
    : 'One clear photo per page, in reading order';
  const hint = pageCount === 0
    ? emptyHint
    : multiple
      ? 'We read them in the order shown'
      : 'Ready to shape into an island';
  const limitLine = fileType === 'pdf'
    ? `1 PDF · up to ${formatMegabytes(MAX_PDF_BYTES)}`
    : `Up to ${MAX_IMAGES} photos · ${formatMegabytes(MAX_IMAGE_BYTES)} each`;

  return (
    <AppShell>
      <PageFrame className="max-w-[980px]">
        <div className="mb-10">
          <button type="button" onClick={() => navigate('/app')} data-testid="link-upload-back" className="inline-flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <ArrowLeft className="size-4" /> Back to overview
          </button>
        </div>
        <div className="grid gap-12 lg:grid-cols-[.85fr_1.15fr] lg:items-center">
          <div>
            <p className="mb-4 field-label text-accent">Create a study island</p>
            <h1 className="font-display text-6xl leading-[.92] tracking-[-0.05em]">
              Bring your<br /><em className="text-primary">notes.</em>
            </h1>
            <p className="mt-6 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Upload the material you already have. A chapter can arrive as a PDF or as several photos — Memorisle will shape it into a clear path of zones.
            </p>
          </div>
          <form onSubmit={submit} className="rounded-[14px] border border-border/80 bg-card p-6 sm:p-9">
            <label className="mb-2 block text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground" htmlFor="island-title">
              Island name
            </label>
            <input
              id="island-title"
              data-testid="input-island-title"
              data-text-size
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Cellular respiration"
              className="mb-6 w-full border-b border-border bg-transparent py-3 text-xl outline-none transition-colors placeholder:text-muted-foreground/50 focus:border-primary"
            />

            <div className="mb-3 grid grid-cols-2 gap-2" role="group" aria-label="Source format">
              <button
                type="button"
                onClick={() => chooseType('pdf')}
                aria-pressed={fileType === 'pdf'}
                data-testid="button-type-pdf"
                className={`flex items-center justify-center gap-2 rounded-[10px] border px-3 py-3 text-xs font-semibold ${fileType === 'pdf' ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground'}`}
              >
                <FileText className="size-4" /> PDF
              </button>
              <button
                type="button"
                onClick={() => chooseType('image')}
                aria-pressed={fileType === 'image'}
                data-testid="button-type-image"
                className={`flex items-center justify-center gap-2 rounded-[10px] border px-3 py-3 text-xs font-semibold ${fileType === 'image' ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground'}`}
              >
                <FileImage className="size-4" /> Images
              </button>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept={fileType === 'pdf' ? PDF_ACCEPT : IMAGE_ACCEPT}
              multiple={fileType === 'image'}
              onChange={(event) => {
                void handleFiles(event.target.files);
                event.target.value = '';
              }}
              className="sr-only"
              data-testid="input-study-file"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              data-testid="button-choose-file"
              className="mb-4 flex w-full flex-col items-center justify-center rounded-[12px] border border-dashed border-primary/35 bg-secondary/15 px-6 py-9 text-center transition-colors hover:bg-secondary/25"
            >
              <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-card text-primary">
                {pageCount ? (fileType === 'pdf' ? <FileText className="size-6" /> : <FileImage className="size-6" />) : <UploadCloud className="size-6" />}
              </span>
              <span className="max-w-full truncate px-2 text-sm font-semibold">{fileSummary}</span>
              <span className="mt-1 max-w-full truncate px-2 text-xs text-muted-foreground">{hint}</span>
              <span className="mt-3 font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground/70" data-testid="text-upload-limit">
                {limitLine}
              </span>
            </button>

            <dl className="mb-6 grid grid-cols-3 gap-px overflow-hidden rounded-[10px] border border-border bg-border">
              {(fileType === 'pdf' ? PDF_DETAILS : IMAGE_DETAILS).map(([label, value]) => (
                <div key={label} className="bg-card px-3 py-2.5">
                  <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground/70">{label}</dt>
                  <dd className="mt-0.5 text-[11px] font-semibold">{value}</dd>
                </div>
              ))}
            </dl>

            {error ? <p className="mb-4 text-xs text-destructive" data-testid="text-upload-error">{error}</p> : status ? <p className="mb-4 text-xs text-muted-foreground" data-testid="text-upload-status">{status}</p> : null}
            <ForgeActionButton type="submit" phase={forge.phase} testId="button-create-island" tone="primary" workingLabel="Building your island" doneLabel="Island built" idle={<>Continue to review <ArrowRight className="size-4" /></>} />
          </form>
        </div>
      </PageFrame>
    </AppShell>
  );
}

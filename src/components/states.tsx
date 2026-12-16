import { AlertCircle, ArrowRight, BookOpen, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';

export function LoadingState({ label = 'Finding your next place to explore…' }: { label?: string }) {
  return (
    <div className="space-y-6" aria-label="Loading">
      <div className="h-5 w-32 animate-pulse rounded-full bg-muted" />
      <div className="h-16 w-3/4 animate-pulse rounded-2xl bg-muted" />
      <div className="grid gap-4 sm:grid-cols-2"><div className="h-36 animate-pulse rounded-[12px] bg-muted" /><div className="h-36 animate-pulse rounded-[12px] bg-muted" /></div>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

export function ErrorState({ onRetry, label = 'We could not load this view.', detail }: { onRetry?: () => void; label?: string; detail?: string }) {
  return (
    <div className="rounded-[12px] border border-destructive/20 bg-destructive/5 p-8 text-center">
      <AlertCircle className="mx-auto mb-3 size-7 text-destructive" />
      <p className="mb-5 text-sm text-foreground">{label}</p>
      {detail && <p className="mx-auto mb-5 max-w-lg break-words text-xs leading-relaxed text-muted-foreground">{detail}</p>}
      {onRetry && <button type="button" onClick={onRetry} data-testid="button-retry" className="inline-flex items-center gap-2 rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background"><RefreshCw className="size-3.5" /> Try again</button>}
    </div>
  );
}

export function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message;
  }
  return '';
}

export function EmptyState({ title, detail, href = '/app/upload', action = 'Create an island' }: { title: string; detail: string; href?: string; action?: string }) {
  return (
    <div className="rounded-[14px] border border-dashed border-border bg-card/60 px-6 py-14 text-center">
      <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-secondary/50 text-primary"><BookOpen className="size-6" strokeWidth={1.6} /></div>
      <h3 className="mb-2 font-display text-3xl tracking-tight">{title}</h3>
      <p className="mx-auto mb-6 max-w-sm text-sm leading-relaxed text-muted-foreground">{detail}</p>
      <Link to={href} data-testid="link-empty-action" className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5">{action}<ArrowRight className="size-4" /></Link>
    </div>
  );
}
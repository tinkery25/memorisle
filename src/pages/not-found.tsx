import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function NotFound() {
  return <div className="grid min-h-[100dvh] place-items-center bg-background px-6 text-center"><div><div className="mx-auto mb-8 grid size-16 place-items-center rounded-[12px] bg-secondary/45 text-primary"><Compass className="size-7" /></div><p className="mb-3 font-mono text-xs text-muted-foreground">404 / off the map</p><h1 className="mb-4 font-display text-6xl tracking-tight">This place is<br /><em className="text-primary">uncharted.</em></h1><p className="mb-7 text-sm text-muted-foreground">Let’s take you back to a familiar path.</p><Link to="/" data-testid="link-not-found-home" className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"><ArrowLeft className="size-4" /> Back to overview</Link></div></div>;
}

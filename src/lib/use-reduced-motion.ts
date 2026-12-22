import { useEffect, useState } from 'react';

/**
 * Read `prefers-reduced-motion` at render time (not module scope): a
 * module-level matchMedia call runs before the document is ready in some
 * browsers and wrongly reports reduced motion, leaving only static fallbacks.
 */
export function useReducedMotion(): boolean {
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  });
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return undefined;
    const onChange = () => setReducedMotion(query.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);
  return reducedMotion;
}

import { useEffect, type RefObject } from 'react';

/**
 * Keep a fixed bottom bar inside the *visual* viewport.
 *
 * At normal zoom this deliberately does nothing: the browser already keeps
 * `bottom: 0` glued to the viewport, and writing offsets while the Android
 * address bar animates makes the bar visibly drift during ordinary scrolling.
 * Only browsers that ignore zoom locking (notably iOS Safari) let a pinch-zoom
 * shrink the visual viewport below the layout viewport; there, fixed elements
 * anchor to the wider layout viewport and slide off screen, so we re-anchor to
 * the visual viewport.
 */
export function usePinnedBottomBar(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const node = ref.current;
    if (!viewport || !node) return;

    let frame = 0;
    let applied = false;
    const apply = () => {
      frame = 0;
      const root = document.documentElement;
      // At normal zoom the browser already keeps `bottom: 0` glued to the
      // viewport, and writing offsets while the Android address bar animates
      // makes the bar visibly drift during ordinary scrolling. Do nothing at
      // all once we are back at scale 1, including on the visualViewport
      // scroll events Android fires while the toolbar collapses.
      if (Math.abs(viewport.scale - 1) < 0.01) {
        if (!applied) return;
        node.style.removeProperty('left');
        node.style.removeProperty('width');
        node.style.removeProperty('bottom');
        applied = false;
        return;
      }
      node.style.left = `${viewport.offsetLeft}px`;
      node.style.width = `${viewport.width}px`;
      // May be negative when pinch-zoomed out: the visual viewport is taller
      // than the layout viewport, so the bar has to sit below the layout edge.
      node.style.bottom = `${root.clientHeight - viewport.offsetTop - viewport.height}px`;
      applied = true;
    };
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(apply);
    };

    apply();
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
    };
  }, [ref]);
}

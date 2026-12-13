import { useEffect, useState } from 'react';

/**
 * True once the bestax `Reveal` with this `id` has played its reveal.
 *
 * Reveal has no callback for it, so this watches the element's classes for
 * the moment it carries both its animation class (`reveal-…`) and
 * `is-revealed`. Reveal's first render, before it has mounted, and its
 * reduced-motion state show the element with `is-revealed` but no animation
 * class: nothing was hidden, so neither counts. With no IntersectionObserver
 * it reveals straight away, and that counts.
 *
 * Pass `watch` false to skip the watching (nothing to reveal). Once true, it
 * stays true.
 */
export function useRevealed(id: string, watch = true): boolean {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (!watch || revealed) return undefined;
    const node = document.getElementById(id);
    if (!node) return undefined;
    // Effects run children first, so Reveal has rendered but not yet
    // re-rendered as mounted: its classes change after this observer is on.
    const observer = new MutationObserver(() => {
      const names = Array.from(node.classList);
      if (names.includes('is-revealed') && names.some(name => name.startsWith('reveal-'))) {
        observer.disconnect();
        setRevealed(true);
      }
    });
    observer.observe(node, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [id, watch, revealed]);

  return revealed;
}

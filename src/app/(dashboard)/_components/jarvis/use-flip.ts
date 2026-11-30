"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

const DURATION = 850;
const EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Reposicionamento animado (FLIP): guarde as posições com `capture()` antes de
 * mudar o layout e, no próximo render, cada [data-flip] desliza da posição
 * antiga para a nova, já com o tamanho novo.
 */
export function useFlip<T extends HTMLElement>() {
  const container = useRef<T>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);

  const capture = useCallback(() => {
    const rects = new Map<string, DOMRect>();
    container.current?.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
      rects.set(el.dataset.flip!, el.getBoundingClientRect());
    });
    before.current = rects;
  }, []);

  useLayoutEffect(() => {
    const first = before.current;
    if (!first) return;
    before.current = null;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const elements = [...(container.current?.querySelectorAll<HTMLElement>("[data-flip]") ?? [])];
    // Primeiro mede tudo no layout final, depois anima.
    elements.forEach((el) => el.getAnimations().forEach((a) => a.id === "flip" && a.cancel()));
    const moves = elements.map((el) => ({ el, from: first.get(el.dataset.flip!), to: el.getBoundingClientRect() }));

    for (const { el, from, to } of moves) {
      if (!from) continue;
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      const scale = to.width > 0 ? from.width / to.width : 1;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(scale - 1) < 0.01) continue;

      const animation = el.animate(
        [
          // De painel para chip, a escala é grande: entra mais transparente.
          { transformOrigin: "top left", transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: scale > 2 ? 0.15 : 1 },
          { transformOrigin: "top left", transform: "none", opacity: 1 },
        ],
        { duration: DURATION, easing: EASING },
      );
      animation.id = "flip";
    }
  });

  return [container, capture] as const;
}

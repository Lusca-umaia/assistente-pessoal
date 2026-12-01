"use client";

import { useEffect, useRef } from "react";
import type { Voice } from "./use-voice";

/** Liga um elemento ao volume da voz, pela variável CSS --level. */
export function useVoiceLevel<T extends HTMLElement>(voice: Voice) {
  const ref = useRef<T>(null);
  const { speaking, level } = voice;

  useEffect(() => {
    const el = ref.current;
    if (!speaking || !el) return;
    let frame = 0;
    const tick = () => {
      el.style.setProperty("--level", level().toFixed(3));
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      el.style.setProperty("--level", "0");
    };
  }, [level, speaking]);

  return ref;
}

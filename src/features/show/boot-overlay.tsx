"use client";

import { useEffect, useRef, useState } from "react";
import { ArcReactor } from "@/features/voice/reactor";

const LEAVE_MS = 700;

/**
 * Antes de começar só existe o reator. O navegador exige um clique ou uma tecla
 * para liberar o som, então é ele que liga o Jarvis; depois a tela fica vazia.
 */
export function BootOverlay({ onStart }: { onStart: (withVoice: boolean) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    button.current?.focus();
  }, []);

  const begin = (withVoice: boolean) => {
    if (leaving) return;
    setLeaving(true);
    onStart(withVoice);
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-black transition-opacity ${leaving ? "opacity-0" : ""}`}
      style={{ transitionDuration: `${LEAVE_MS}ms` }}
    >
      <button
        ref={button}
        type="button"
        onClick={() => begin(true)}
        className="group flex flex-col items-center rounded-full p-6 outline-none"
      >
        <ArcReactor
          className={`w-56 transition duration-700 ${leaving ? "scale-0" : "group-hover:scale-105 group-focus-visible:scale-105"}`}
        />
        <span className="mt-10 font-display text-lg font-medium text-gray-700 transition group-hover:text-hud-cyan group-focus-visible:text-hud-cyan">
          Iniciar Jarvis
        </span>
      </button>
      <button
        type="button"
        onClick={() => begin(false)}
        className="mt-2 rounded-sm px-3 py-1.5 text-sm text-gray-500 outline-none hover:text-gray-700 focus-visible:ring-2 focus-visible:ring-hud-cyan/60"
      >
        Abrir sem voz
      </button>
    </div>
  );
}

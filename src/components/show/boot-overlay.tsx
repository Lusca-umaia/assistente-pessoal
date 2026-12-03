"use client";

import { useEffect, useRef, useState } from "react";
import { Reactor } from "@/components/voice/reactor";

const LEAVE_MS = 700;

/** O navegador só libera som depois de um clique ou tecla: é ele que liga o Jarvis. */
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
      <button ref={button} type="button" onClick={() => begin(true)} className="group flex flex-col items-center rounded-full p-8 outline-none">
        <Reactor className={`w-56 transition-transform duration-700 ${leaving ? "scale-0" : "group-hover:scale-105 group-focus-visible:scale-105"}`} />
        <span className="wide mt-10 text-xl">Iniciar o dia</span>
      </button>
      <button type="button" onClick={() => begin(false)} className="rounded-md px-3 py-2 text-[15px] text-ink-3 hover:text-ink">
        Entrar sem voz
      </button>
    </div>
  );
}

"use client";

import { useEffect, useRef } from "react";
import { PowerIcon, VolumeXIcon } from "lucide-react";
import { useDashboard } from "../../context";
import { ArcReactor } from "./arc-reactor";

/**
 * Tela de inicialização. O navegador só deixa uma página falar depois de um
 * clique (ou tecla), então o Jarvis "liga" aqui e já começa o briefing.
 */
export function BootOverlay({ onStart }: { onStart: (withVoice: boolean) => void }) {
  const { data } = useDashboard();
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    button.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onStart(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStart]);

  const openTasks = data.tasks.today.filter((t) => t.statusGroup !== "done").length + data.tasks.overdue.length;
  const usd = data.quotes?.find((q) => q.code === "USD");
  const lines = [
    "Inicializando núcleo de voz…",
    data.notion.configured
      ? data.notion.error
        ? "Notion · falha na conexão"
        : `Notion · ${data.notion.count} tarefas sincronizadas`
      : "Notion · não configurado",
    `Agenda · ${data.agenda.length} compromisso${data.agenda.length === 1 ? "" : "s"} hoje`,
    data.weather ? `Clima · ${data.weather.city} ${data.weather.temperature}°C` : "Clima · sem sinal",
    usd ? `Mercado · USD ${usd.value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "Mercado · sem sinal",
    `${openTasks} item${openTasks === 1 ? "" : "s"} exigem sua atenção`,
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Inicializar J.A.R.V.I.S."
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black"
    >
      <div className="hud-scanline" />
      <div className="hud-backdrop absolute inset-0 opacity-60" />

      <div className="relative flex w-full max-w-md flex-col items-center px-6 text-center">
        <ArcReactor className="w-52" />

        <h1 className="hud-glow mt-6 font-display text-3xl font-semibold tracking-[0.5em] text-hud-cyan">J.A.R.V.I.S.</h1>
        <p className="mt-1 font-display text-[11px] tracking-[0.3em] text-gray-500 uppercase">Central pessoal</p>

        <ul className="mt-8 w-full space-y-1.5 text-left font-mono text-xs text-gray-500">
          {lines.map((line, i) => (
            <li key={i} className="hud-boot-line flex gap-2" style={{ animationDelay: `${250 + i * 220}ms` }}>
              <span className="text-hud-cyan">›</span>
              <span>{line}</span>
              <span className="ml-auto text-hud-green">OK</span>
            </li>
          ))}
        </ul>

        <button
          ref={button}
          type="button"
          onClick={() => onStart(true)}
          className="hud-boot-line group mt-10 flex items-center gap-3 rounded-sm border border-hud-cyan/60 bg-hud-cyan/10 px-6 py-3 font-display text-sm font-semibold tracking-[0.3em] text-hud-cyan uppercase shadow-[0_0_30px_-8px_var(--color-hud-cyan)] transition hover:bg-hud-cyan/20 focus-visible:ring-2 focus-visible:ring-hud-cyan focus-visible:outline-none"
          style={{ animationDelay: `${300 + lines.length * 220}ms` }}
        >
          <PowerIcon className="size-4 transition group-hover:drop-shadow-[0_0_6px_var(--color-hud-cyan)]" />
          Inicializar
        </button>
        <button
          type="button"
          onClick={() => onStart(false)}
          className="hud-boot-line mt-3 flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700"
          style={{ animationDelay: `${400 + lines.length * 220}ms` }}
        >
          <VolumeXIcon className="size-3.5" /> Entrar em silêncio <kbd className="ml-1 font-mono text-[10px] text-gray-400">Esc</kbd>
        </button>
      </div>
    </div>
  );
}

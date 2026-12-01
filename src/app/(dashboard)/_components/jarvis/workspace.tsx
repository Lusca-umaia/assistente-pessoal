"use client";

import { useEffect } from "react";
import Link from "next/link";
import { CalendarRangeIcon, NewspaperIcon, RefreshCwIcon, TrendingUpIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { NEWS_TOPICS } from "@/services/news/topics";
import { useDashboard } from "../../context";
import { ArcReactor } from "./arc-reactor";
import { useVoiceLevel } from "./core-panel";
import { DayPanel } from "./day-panel";
import { FocusCard } from "./focus-card";
import { HudButton } from "./hud";
import { useNow } from "./hooks";
import { MarketsPanel, NewsPanel, NotesPanel, SuggestionPanel, WeatherIcon, WeatherPanel, WeekPanel } from "./panels";
import { RecentMeetingsPanel } from "./recent-meetings";
import type { Desk, DrawerId } from "./use-desk";
import type { Voice } from "./use-voice";

interface Chip {
  id: DrawerId;
  label: string;
  /** Descrição completa, para leitores de tela e dica. */
  title: string;
  icon: React.ReactNode;
}

const iconButton =
  "flex size-9 items-center justify-center rounded-sm text-gray-600 outline-none transition hover:text-hud-cyan focus-visible:ring-2 focus-visible:ring-hud-cyan/60 disabled:opacity-40 [&_svg]:size-4.5";

/** Faixa do topo: relógio e o que foi apresentado, recolhido em chips. */
function TopBar({ voice, open, onToggle }: {
  voice: Voice;
  open: DrawerId | null;
  onToggle: (id: DrawerId) => void;
}) {
  const { data, isSyncing: busy, startSync, run } = useDashboard();
  const now = useNow();
  const reactor = useVoiceLevel<HTMLDivElement>(voice);

  const time = now
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: data.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now)
    : "--:--";
  const usd = data.quotes?.find((q) => q.code === "USD");
  const planned = data.week.slice(1).reduce((n, d) => n + d.tasks.filter((t) => !t.done).length, 0);

  const chips: Chip[] = [];
  if (data.weather) {
    const { temperature, description, code, isDay } = data.weather;
    chips.push({
      id: "clima",
      label: `${temperature}°`,
      title: `Clima: ${temperature} graus, ${description}`,
      icon: <WeatherIcon code={code} isDay={isDay} />,
    });
  }
  if (usd) {
    chips.push({
      id: "mercado",
      label: usd.value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }),
      title: "Mercado: dólar, euro e bitcoin",
      icon: <TrendingUpIcon />,
    });
  }
  if (data.news.length > 0) chips.push({ id: "noticias", label: "Notícias", title: "Notícias de hoje", icon: <NewspaperIcon /> });
  chips.push({ id: "semana", label: planned > 0 ? `Semana, ${planned}` : "Semana", title: "Próximos dias", icon: <CalendarRangeIcon /> });

  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <div data-flip="nucleo" className="flex items-center gap-3">
        <ArcReactor ref={reactor} active={voice.speaking} className="w-11 shrink-0" />
        <div>
          <p className="font-display text-2xl leading-none font-semibold text-gray-900 tabular-nums" aria-label={`Agora: ${time}`}>
            {time}
          </p>
          <p className="mt-1 text-xs text-gray-500 first-letter:uppercase">{data.todayLabel}</p>
        </div>
      </div>

      <nav aria-label="Informações do dia" className="order-last flex w-full min-w-0 items-center gap-2 overflow-x-auto pb-1 xl:order-none xl:w-auto xl:flex-1 xl:pb-0">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            data-flip={chip.id}
            aria-expanded={open === chip.id}
            aria-controls="gaveta"
            title={chip.title}
            onClick={() => onToggle(chip.id)}
            className={cn(
              "flex h-9 shrink-0 items-center gap-2 rounded-sm border bg-black px-3 text-sm whitespace-nowrap tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-hud-cyan/60 [&_svg]:size-4",
              open === chip.id ? "border-hud-cyan/60 text-hud-cyan" : "border-hud-cyan/15 text-gray-700 hover:border-hud-cyan/40 hover:text-hud-cyan",
            )}
          >
            {chip.icon}
            {chip.label}
          </button>
        ))}
      </nav>

      <div className="ml-auto flex items-center gap-2">
        {run?.status === "error" && !busy && (
          <button
            type="button"
            onClick={() => startSync("manual")}
            title={run.error ?? undefined}
            className="flex h-9 items-center gap-2 px-2 text-sm text-hud-red hover:underline"
          >
            <TriangleAlertIcon className="size-4" aria-hidden /> Atualização falhou, tentar de novo
          </button>
        )}
        <div className="flex flex-col items-end">
          <HudButton
            variant="primary"
            onClick={() => startSync("manual")}
            disabled={busy}
            title="Busca a agenda, as transcrições das reuniões e gera os resumos"
          >
            <RefreshCwIcon className={cn(busy && "animate-spin")} />
            <span className="max-sm:sr-only">{busy ? "Atualizando…" : "Atualizar"}</span>
          </HudButton>
          <span className="mt-1 max-w-56 truncate text-[11px] text-gray-500">
            {busy
              ? (run?.log.split("\n").at(-1)?.replace(/^\[[^\]]+\] /, "") ?? "Começando…")
              : run?.finishedAt
                ? `Atualizado às ${new Date(run.finishedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
                : "Ainda não atualizado hoje"}
          </span>
        </div>
      </div>
    </header>
  );
}

/** Mesa de trabalho: o que fazer agora, as tarefas de hoje e o resto do dia. */
export function Workspace({ voice, desk }: { voice: Voice; desk: Desk }) {
  const { data } = useDashboard();
  const { plan, skip, drawer: open, setDrawer: setOpen, actions } = desk;

  // Esc fecha a gaveta aberta.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const drawer: Record<DrawerId, React.ReactNode> = {
    clima: <WeatherPanel />,
    mercado: <MarketsPanel />,
    noticias: (
      <NewsPanel topics={NEWS_TOPICS.filter((t) => data.news.some((n) => n.topic === t))} active={null} />
    ),
    semana: <WeekPanel />,
  };

  return (
    <div className="col-span-full flex min-w-0 flex-col gap-5">
      <TopBar voice={voice} open={open} onToggle={(id) => setOpen(open === id ? null : id)} />

      {open && (
        <div id="gaveta" key={open} className="jarvis-enter relative">
          <button
            type="button"
            onClick={() => setOpen(null)}
            className={cn(iconButton, "absolute top-0.5 right-1 z-10")}
            aria-label="Fechar"
            title="Fechar (Esc)"
          >
            <XIcon />
          </button>
          <div className="max-h-[60vh] overflow-y-auto">{drawer[open]}</div>
        </div>
      )}

      {/* Na ordem da manhã: o que fazer agora, o dia (agenda e tarefas), as reuniões que já passaram. */}
      {plan && (
        <>
          <div data-flip="foco" className="jarvis-enter">
            <FocusCard plan={plan} onSkip={skip} actions={actions} />
          </div>
          <div data-flip="agenda" className="min-w-0">
            <DayPanel plan={plan} />
            <Link href="/tarefas" className="mt-2 inline-block text-sm text-hud-cyan hover:underline">
              Ver todas as tarefas →
            </Link>
          </div>
          <RecentMeetingsPanel />
          <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-2">
            {data.ai.enabled && <SuggestionPanel />}
            <NotesPanel />
          </div>
        </>
      )}
    </div>
  );
}

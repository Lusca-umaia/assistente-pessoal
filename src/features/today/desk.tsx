"use client";

import { useEffect } from "react";
import Link from "next/link";
import { CalendarRangeIcon, MailIcon, MoonIcon, NewspaperIcon, PlusIcon, RefreshCwIcon, TrendingUpIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { plural } from "@/lib/speech-text";
import { unreadLabel } from "@/lib/unread";
import { cn } from "@/lib/utils";
import type { DrawerId } from "@/services/jarvis/commands";
import { NEWS_TOPICS } from "@/services/news/topics";
import { useDashboard } from "@/features/dashboard/context";
import { ArcReactor } from "@/features/voice/reactor";
import { ClosingInvite, ClosingPanel } from "./closing-panel";
import { useVoiceLevel } from "@/features/show/core-panel";
import { DayPanel } from "./day-rail";
import { FocusCard } from "./focus";
import { useNow, useStored } from "@/lib/hooks";
import { EmailPanel, MarketsPanel, MissionsPanel, NewsPanel, WeatherIcon, WeatherPanel, WeekPanel } from "./panels";
import { ProposalProvider } from "@/features/tasks/proposal-context";
import { ProposalPanel } from "@/features/tasks/proposal-panel";
import type { Desk } from "./use-desk";
import type { Voice } from "@/features/voice/use-voice";

interface Chip {
  id: DrawerId;
  label: string;
  /** Descrição completa, para leitores de tela e dica. */
  title: string;
  icon: React.ReactNode;
}

const iconButton =
  "flex size-9 items-center justify-center rounded-sm text-gray-600 outline-none transition hover:text-hud-cyan focus-visible:ring-2 focus-visible:ring-hud-cyan/60 disabled:opacity-40 [&_svg]:size-4.5";

/** Problemas nas fontes: só aparecem quando existem. */
function useAlerts() {
  const { data } = useDashboard();
  return [
    data.notion.error && { key: "notion", text: "Notion com erro", detail: data.notion.error },
    data.email.error && { key: "gmail", text: "Gmail com erro", detail: data.email.error },
  ].filter((a): a is { key: string; text: string; detail: string } => Boolean(a));
}

/** Faixa do topo: relógio e o que foi apresentado, recolhido em chips. */
function TopBar({ voice, open, onToggle, onOpenClosing, onNewTask }: {
  voice: Voice;
  open: DrawerId | null;
  onToggle: (id: DrawerId) => void;
  onOpenClosing: () => void;
  onNewTask: () => void;
}) {
  const { data, isSyncing, isSyncingNotion, startSync, run, digest, loadDigest } = useDashboard();
  useEffect(() => loadDigest(), [loadDigest]);
  const now = useNow();
  const reactor = useVoiceLevel<HTMLDivElement>(voice);
  const alerts = useAlerts();
  const busy = isSyncing || isSyncingNotion;

  const time = now
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: data.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now)
    : "--:--";
  const usd = data.quotes?.find((q) => q.code === "USD");
  const planned = data.week.slice(1).reduce((n, d) => n + d.tasks.filter((t) => t.statusGroup !== "done").length, 0);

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
  if (data.email.connected) {
    const useful = digest?.useful.length ?? 0;
    chips.push({
      id: "email",
      label: useful > 0 ? plural(useful, "e-mail útil", "e-mails úteis") : unreadLabel(data.email.unread),
      title: `E-mail: ${unreadLabel(data.email.unread)} não lidos`,
      icon: <MailIcon />,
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

      <nav aria-label="Informações do dia" className="flex min-w-0 items-center gap-2 max-md:order-last max-md:w-full max-md:overflow-x-auto max-md:pb-1 md:flex-1 md:flex-wrap">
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

      <div className="ml-auto flex items-center gap-1">
        {alerts.map((a) => (
          <Link key={a.key} href="/integracoes" title={a.detail} className="flex h-9 items-center gap-2 px-2 text-sm text-hud-red hover:underline">
            <TriangleAlertIcon className="size-4" aria-hidden /> {a.text}
          </Link>
        ))}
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
        {data.taskOptions && (
          <button type="button" onClick={onNewTask} className={iconButton} aria-label="Nova tarefa" title="Nova tarefa">
            <PlusIcon />
          </button>
        )}
        <button type="button" onClick={onOpenClosing} className={iconButton} aria-label="Fechar o dia" title="Fechar o dia">
          <MoonIcon />
        </button>
        <button
          type="button"
          onClick={() => startSync("manual")}
          disabled={busy}
          className={iconButton}
          aria-label={busy ? "Sincronizando" : "Sincronizar"}
          title={busy ? (run?.log.split("\n").at(-1)?.replace(/^\[[^\]]+\] /, "") ?? "Sincronizando") : "Sincronizar"}
        >
          <RefreshCwIcon className={cn(busy && "animate-spin")} />
        </button>
      </div>
    </header>
  );
}

/** Mesa de trabalho: o que fazer agora, as tarefas de hoje e o resto do dia. */
export function Workspace({ voice, desk, summaries, onOpenClosing, onCloseClosing }: {
  voice: Voice;
  desk: Desk;
  summaries: Record<string, string>;
  onOpenClosing: () => void;
  onCloseClosing: () => void;
}) {
  const { data } = useDashboard();
  const { plan, skip, drawer: open, setDrawer: setOpen, actions, closing, proposal } = desk;
  const [dismissed, dismiss] = useStored("jarvis:sem-fechamento", "");

  const hasDay = data.tasks.today.length + data.tasks.overdue.length + data.tasks.doneToday.length > 0;
  const invite = plan !== null && plan.now >= data.workEnd && !plan.meeting && !data.closing && hasDay && dismissed !== data.today;

  useEffect(() => {
    if (!open && !closing.open && !proposal.proposal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || closing.saving || proposal.saving) return;
      if (proposal.proposal) proposal.close();
      else if (open) setOpen(null);
      else onCloseClosing();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closing.open, closing.saving, onCloseClosing, open, proposal, setOpen]);

  const drawer: Record<DrawerId, React.ReactNode> = {
    clima: <WeatherPanel />,
    mercado: <MarketsPanel />,
    email: <EmailPanel />,
    noticias: (
      <NewsPanel topics={NEWS_TOPICS.filter((t) => data.news.some((n) => n.topic === t))} active={null} summaries={summaries} />
    ),
    semana: <WeekPanel />,
  };

  return (
    <ProposalProvider value={proposal}>
    <div className="col-span-full flex min-w-0 flex-col gap-5">
      <TopBar voice={voice} open={open} onToggle={(id) => setOpen(open === id ? null : id)} onOpenClosing={onOpenClosing} onNewTask={proposal.openBlank} />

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

      {proposal.proposal && <ProposalPanel state={proposal} onClose={proposal.close} />}

      {closing.open && <ClosingPanel closing={closing} actions={actions} onClose={onCloseClosing} />}

      {plan && !closing.open && !proposal.proposal && (
        <>
          {invite && <ClosingInvite onOpen={onOpenClosing} onDismiss={() => dismiss(data.today)} />}
          <div data-flip="foco" className="jarvis-enter">
            <FocusCard plan={plan} onSkip={skip} actions={actions} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <div data-flip="tarefas" className="min-w-0">
              <MissionsPanel showSetup={plan.focus !== null || plan.meeting !== null} />
            </div>
            <div data-flip="agenda" className="min-w-0">
              <DayPanel plan={plan} />
            </div>
          </div>
        </>
      )}
    </div>
    </ProposalProvider>
  );
}

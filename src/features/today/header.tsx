"use client";

import { useEffect } from "react";
import Link from "next/link";
import { MoonIcon, PlusIcon, RefreshCwIcon } from "lucide-react";
import { IconButton } from "@/components/button";
import { useDashboard } from "@/features/dashboard/context";
import { brl } from "@/features/info/markets";
import { Reactor } from "@/features/voice/reactor";
import type { Voice } from "@/features/voice/use-voice";
import { useVoiceLevel } from "@/features/voice/use-voice-level";
import { useNow } from "@/lib/hooks";
import { plural } from "@/lib/speech-text";
import { unreadLabel } from "@/lib/unread";
import { cn } from "@/lib/utils";
import type { DrawerId } from "@/services/jarvis/commands";

interface Props {
  voice: Voice;
  open: DrawerId | null;
  onToggle: (id: DrawerId) => void;
  onOpenClosing: () => void;
  onNewTask: () => void;
}

/** O que foi apresentado, recolhido em palavras que abrem de novo. */
function useGlances() {
  const { data, digest, loadDigest } = useDashboard();
  useEffect(() => loadDigest(), [loadDigest]);

  const glances: { id: DrawerId; label: string }[] = [];
  if (data.weather) glances.push({ id: "clima", label: `${data.weather.temperature}°, ${data.weather.description}` });
  const usd = data.quotes?.find((q) => q.code === "USD");
  if (usd) glances.push({ id: "mercado", label: `Dólar ${brl(usd.value)}` });
  if (data.email.connected) {
    const useful = digest?.useful.length ?? 0;
    glances.push({ id: "email", label: useful > 0 ? plural(useful, "e-mail útil", "e-mails úteis") : unreadLabel(data.email.unread) });
  }
  if (data.news.length > 0) glances.push({ id: "noticias", label: "Notícias" });
  return glances;
}

export function Header({ voice, open, onToggle, onOpenClosing, onNewTask }: Props) {
  const { data, isSyncing, isSyncingNotion, startSync, run } = useDashboard();
  const now = useNow();
  const reactor = useVoiceLevel<HTMLDivElement>(voice);
  const glances = useGlances();
  const busy = isSyncing || isSyncingNotion;

  const time = now
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: data.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now)
    : "--:--";

  const problems = [
    data.notion.error && `Notion: ${data.notion.error}`,
    data.email.error && `Gmail: ${data.email.error}`,
    run?.status === "error" && !busy && `A atualização falhou: ${run.error}`,
  ].filter((p): p is string => Boolean(p));

  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-5 sm:gap-x-8">
      <div className="flex min-w-0 items-center gap-3 max-lg:flex-1 sm:gap-5">
        <Reactor ref={reactor} speaking={voice.speaking} className="w-12 shrink-0 sm:w-20" />
        <div>
          <p className="wide text-4xl leading-none tabular-nums" aria-label={`Agora: ${time}`}>
            {time}
          </p>
          <p className="mt-2 text-sm text-ink-3 first-letter:uppercase">{data.todayLabel}</p>
        </div>
      </div>

      <div className="ml-auto flex items-center gap-1 lg:order-last">
        {data.taskOptions && (
          <IconButton label="Nova tarefa" onClick={onNewTask}>
            <PlusIcon />
          </IconButton>
        )}
        <IconButton label="Fechar o dia" onClick={onOpenClosing}>
          <MoonIcon />
        </IconButton>
        <IconButton label={busy ? "Atualizando" : "Atualizar"} onClick={() => startSync("manual")} disabled={busy}>
          <RefreshCwIcon className={cn(busy && "animate-spin")} />
        </IconButton>
      </div>

      <div aria-label="Informações do dia" role="group" className="flex flex-wrap gap-x-6 gap-y-1 max-lg:w-full">
        {glances.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            // As notícias saem do palco e encolhem até aqui.
            data-flip={id === "noticias" ? "noticias" : undefined}
            aria-expanded={open === id}
            aria-controls="gaveta"
            onClick={() => onToggle(id)}
            className={cn(
              "py-1.5 text-[15px] underline decoration-line decoration-2 underline-offset-[6px] transition-colors hover:decoration-ink",
              open === id ? "text-ink decoration-ink" : "text-ink-2 hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {problems.length > 0 && (
        <div role="alert" className="order-last w-full space-y-1 text-sm text-late">
          {problems.map((p) => (
            <p key={p}>
              {p}{" "}
              <Link href="/ajustes" className="underline underline-offset-4">
                Ver em Ajustes
              </Link>
            </p>
          ))}
        </div>
      )}
    </header>
  );
}

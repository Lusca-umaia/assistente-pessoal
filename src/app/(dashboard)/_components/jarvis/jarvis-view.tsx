"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Loader2Icon, PlayIcon, RefreshCwIcon, SquareIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { type BriefingMode, buildBriefing } from "../../briefing";
import { useDashboard } from "../../context";
import { ArcReactor } from "./arc-reactor";
import { BootOverlay } from "./boot-overlay";
import { readStored, useNow, useSpeech, type VoiceEngine, writeStored } from "./hooks";
import { HudButton, Stat } from "./hud";
import {
  AgendaPanel,
  AreasPanel,
  BacklogPanel,
  MarketsPanel,
  MissionsPanel,
  NotesPanel,
  PreviousMeetingsPanel,
  SuggestionPanel,
  WeatherPanel,
  WeekPanel,
} from "./panels";

const BOOTED_KEY = "jarvis:iniciado"; // sessionStorage: já passou pela tela de inicialização nesta aba
const LAST_FULL_KEY = "jarvis:briefing-completo"; // localStorage: dia do último briefing completo

function subscribeSession(onChange: () => void) {
  window.addEventListener("jarvis-storage", onChange);
  return () => window.removeEventListener("jarvis-storage", onChange);
}

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return "Bom dia";
  if (hour >= 12 && hour < 18) return "Boa tarde";
  return "Boa noite";
}

/** Relógio grande do topo. */
function Clock({ timeZone }: { timeZone: string }) {
  const now = useNow();
  const fmt = (o: Intl.DateTimeFormatOptions) => (now ? new Intl.DateTimeFormat("pt-BR", { timeZone, ...o }).format(now) : null);
  const time = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) ?? "--:--";
  const seconds = fmt({ second: "2-digit" })?.padStart(2, "0") ?? "--";

  return (
    <p className="font-display text-5xl leading-none font-semibold text-gray-900 tabular-nums @lg:text-6xl @2xl:text-7xl" aria-label={`Agora: ${time}`}>
      {time}
      <span className="ml-1 text-xl text-hud-cyan/70 @lg:text-2xl @2xl:text-3xl">{seconds}</span>
    </p>
  );
}

/** Luz de status da barra superior. */
function Dot({ tone }: { tone: string }) {
  return (
    <span
      className={cn(
        "size-1.5 rounded-full",
        tone === "green" && "bg-hud-green shadow-[0_0_6px_var(--color-hud-green)]",
        tone === "gold" && "bg-hud-gold",
        tone === "red" && "bg-hud-red shadow-[0_0_6px_var(--color-hud-red)]",
        tone === "cyan" && "animate-pulse bg-hud-cyan",
      )}
    />
  );
}

function StatusBar() {
  const { data, isSyncing, isSyncingNotion, startSync, run } = useDashboard();

  const notion = !data.notion.configured
    ? { tone: "gold", text: "Notion não configurado" }
    : data.notion.error
      ? { tone: "red", text: "Notion com erro" }
      : {
          tone: "green",
          text: `Notion ${data.notion.syncedAt ? new Date(data.notion.syncedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: data.timeZone }) : ""}`,
        };
  const google = isSyncing
    ? { tone: "cyan", text: run?.log.split("\n").at(-1)?.replace(/^\[[^\]]+\] /, "") ?? "Atualizando…" }
    : run?.status === "error"
      ? { tone: "red", text: "Google com erro" }
      : { tone: "green", text: "Agenda e reuniões" };

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-hud-cyan/10 pb-4">
      <div className="flex items-baseline gap-3">
        <span className="hud-glow font-display text-lg font-semibold tracking-[0.45em] text-hud-cyan">J.A.R.V.I.S.</span>
        <span className="hidden font-mono text-[10px] text-gray-400 sm:inline">v2.0 · online</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1 text-[11px] tracking-wide text-gray-500 uppercase">
        <Link href="/integracoes" className="flex items-center gap-2 hover:text-hud-cyan" title="Conexão com o Notion">
          <Dot tone={notion.tone} /> {notion.text}
        </Link>
        <span className="flex min-w-0 items-center gap-2">
          <Dot tone={google.tone} /> <span className="max-w-72 truncate normal-case">{google.text}</span>
        </span>
      </div>
      <HudButton onClick={() => startSync("manual")} disabled={isSyncing || isSyncingNotion}>
        {isSyncing || isSyncingNotion ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
        {isSyncing || isSyncingNotion ? "Sincronizando" : "Sincronizar"}
      </HudButton>
    </div>
  );
}

/** Central do Jarvis: saudação falada, tarefas do dia, semana, clima e mercado. */
export function JarvisView() {
  const { data } = useDashboard();
  const speech = useSpeech({ piperAvailable: data.voice.piper });
  const now = useNow();
  const booted = useSyncExternalStore(
    subscribeSession,
    () => readStored(BOOTED_KEY, "session") === "1",
    () => true, // no servidor não mostra a tela de inicialização (evita piscar)
  );

  const hour = now ? Number(new Intl.DateTimeFormat("pt-BR", { timeZone: data.timeZone, hour: "numeric", hourCycle: "h23" }).format(now)) : 9;

  // Parado, mostra o resumo das tarefas; falando, exatamente o texto enviado à voz.
  const preview = useMemo(() => buildBriefing(data, "tasks"), [data]);
  const [spoken, setSpoken] = useState<string[] | null>(null);

  const play = useCallback(
    (mode: BriefingMode) => {
      if (mode === "full") writeStored(LAST_FULL_KEY, data.today);
      const lines = buildBriefing(data, mode);
      setSpoken(lines);
      speech.speak(lines);
    },
    [data, speech],
  );

  const start = useCallback(
    (withVoice: boolean) => {
      writeStored(BOOTED_KEY, "1", "session");
      if (!withVoice || speech.muted) return;
      // Primeira abertura do dia: briefing completo (clima, dólar, semana). Depois: só as tarefas.
      play(readStored(LAST_FULL_KEY) === data.today ? "tasks" : "full");
    },
    [data.today, play, speech.muted],
  );

  return (
    <>
      {!booted && <BootOverlay onStart={start} />}

      <StatusBar />

      {/* Núcleo: reator, saudação, relógio e briefing */}
      <section className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="hud-panel @container p-5 sm:p-6">
          <div className="flex h-full flex-col items-center gap-6 @xl:flex-row">
          <ArcReactor active={speech.speaking} className="w-40 shrink-0 @xl:w-48" />

          <div className="w-full min-w-0 flex-1 max-@xl:text-center">
            <p className="hud-label">{data.todayLabel}</p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-gray-900 @lg:text-3xl">
              {greeting(hour)}
              {data.firstName && <span className="text-hud-cyan">, {data.firstName}</span>}.
            </h1>
            <div className="mt-3">
              <Clock timeZone={data.timeZone} />
            </div>

            <div className="mt-5 grid grid-cols-2 gap-4 @md:grid-cols-4">
              <Stat value={data.tasks.today.filter((t) => t.statusGroup !== "done").length} label="hoje" />
              <Stat value={data.tasks.overdue.length} label="atrasadas" tone={data.tasks.overdue.length ? "red" : "cyan"} />
              <Stat value={data.agenda.length} label="eventos" />
              <Stat
                value={data.week.slice(1).reduce((n, d) => n + d.deadlines.filter((t) => t.statusGroup !== "done").length, 0)}
                label="prazos na semana"
                tone="gold"
              />
            </div>
          </div>
          </div>
        </div>

        {/* Briefing */}
        <div className="hud-panel flex flex-col p-5" style={{ animationDelay: "80ms" }}>
          <div className="flex items-center gap-2">
            <span className={cn("size-1.5 rounded-full", speech.speaking ? "animate-pulse bg-hud-gold" : "bg-hud-cyan")} />
            <h2 className="hud-label">{speech.speaking ? "Transmitindo" : "Briefing"}</h2>
            <button
              type="button"
              onClick={() => {
                if (!speech.muted) speech.stop();
                speech.setMuted(!speech.muted);
              }}
              className="ml-auto rounded-sm p-1 text-gray-500 hover:text-hud-cyan"
              title={speech.muted ? "Ativar voz ao abrir" : "Não falar ao abrir"}
              aria-label={speech.muted ? "Ativar voz ao abrir" : "Não falar ao abrir"}
            >
              {speech.muted ? <VolumeXIcon className="size-4" /> : <Volume2Icon className="size-4" />}
            </button>
          </div>

          <BriefingText lines={speech.speaking && spoken ? spoken : preview} current={speech.speaking ? speech.current : -1} />

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {speech.speaking ? (
              <HudButton variant="danger" onClick={speech.stop}>
                <SquareIcon /> Parar
              </HudButton>
            ) : (
              <>
                <HudButton variant="primary" onClick={() => play("full")} disabled={!speech.supported}>
                  <PlayIcon /> Briefing completo
                </HudButton>
                <HudButton onClick={() => play("tasks")} disabled={!speech.supported}>
                  Só tarefas
                </HudButton>
              </>
            )}
          </div>

          <VoiceSettings speech={speech} />
        </div>
      </section>

      {/* Telemetria */}
      <div className="mb-6 grid gap-6 md:grid-cols-2">
        <WeatherPanel delay={120} />
        <MarketsPanel delay={160} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-6 xl:col-span-2">
          <MissionsPanel delay={200} />
          <WeekPanel delay={240} />
          <SuggestionPanel delay={280} />
          <PreviousMeetingsPanel delay={320} />
        </div>
        <div className="grid content-start gap-6 md:grid-cols-2 xl:grid-cols-1">
          <AgendaPanel delay={220} />
          <AreasPanel delay={260} />
          <BacklogPanel delay={300} />
          <NotesPanel delay={340} />
        </div>
      </div>
    </>
  );
}

const selectClass =
  "h-8 min-w-0 truncate rounded-sm border border-hud-cyan/15 bg-black px-2 text-xs text-gray-600 focus:border-hud-cyan/50 focus:outline-none";

/** Motor de voz (local ou navegador), efeito de IA e voz do navegador. */
function VoiceSettings({ speech }: { speech: ReturnType<typeof useSpeech> }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-hud-cyan/10 pt-3 text-xs text-gray-500">
      <label className="flex items-center gap-2">
        <span className="font-display tracking-[0.16em] uppercase">Voz</span>
        <select
          value={speech.engine}
          onChange={(e) => speech.setEngine(e.target.value as VoiceEngine)}
          aria-label="Motor de voz"
          className={selectClass}
        >
          <option value="piper" disabled={!speech.piperAvailable}>
            Jarvis local{speech.piperAvailable ? "" : " (não instalada)"}
          </option>
          <option value="browser">Navegador</option>
        </select>
      </label>

      {speech.engine === "piper" ? (
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={speech.fx}
            onChange={(e) => speech.setFx(e.target.checked)}
            className="size-3.5 accent-hud-cyan"
          />
          Efeito de IA
        </label>
      ) : (
        speech.voices.length > 0 && (
          <select
            value={speech.voice?.voiceURI ?? ""}
            onChange={(e) => speech.setVoiceURI(e.target.value)}
            aria-label="Voz do navegador"
            className={cn(selectClass, "max-w-52")}
          >
            {speech.voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name.replace(/^(Microsoft|Google)\s*/, "").replace(/ Online \(Natural\).*$/, " (natural)")}
              </option>
            ))}
          </select>
        )
      )}

      <p className="w-full text-[11px] text-gray-400">
        {speech.engine === "piper"
          ? "Voz local (Piper) gerada no seu computador, com timbre de IA."
          : !speech.piperAvailable
            ? "Para a voz local do Jarvis, rode npm run voice:install e reinicie o servidor."
            : speech.hasNaturalVoices
              ? "Vozes (natural) são as neurais do Microsoft Edge."
              : "Dica: no Microsoft Edge aparecem vozes neurais (natural) bem mais realistas."}
        {!speech.supported && " Este navegador não tem síntese de voz."}
      </p>
    </div>
  );
}

/** Texto do briefing; durante a fala, destaca a frase atual. */
function BriefingText({ lines, current }: { lines: string[]; current: number }) {
  return (
    <div className="mt-3 max-h-64 flex-1 space-y-1.5 overflow-y-auto pr-1 text-sm leading-6" aria-live="polite">
      {lines.map((line, i) => (
        <p
          key={i}
          className={cn(
            "transition-colors duration-300",
            current === -1 && "text-gray-600",
            current !== -1 && i < current && "text-gray-500",
            current === i && "hud-glow text-hud-cyan",
            current !== -1 && i > current && "text-gray-400",
          )}
        >
          {line}
        </p>
      ))}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Loader2Icon, RefreshCwIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { type SectionId, sectionOf, topicOf } from "@/services/jarvis/steps";
import { useDashboard } from "../../context";
import { BootOverlay } from "./boot-overlay";
import { CorePanel } from "./core-panel";
import { Dock } from "./dock";
import { readStored, writeStored } from "./hooks";
import { HudButton } from "./hud";
import {
  AgendaPanel,
  AreasPanel,
  BacklogPanel,
  EmailPanel,
  MarketsPanel,
  MissionsPanel,
  MotivationPanel,
  NewsPanel,
  NotesPanel,
  PreviousMeetingsPanel,
  SuggestionPanel,
  WeatherPanel,
  WeekPanel,
} from "./panels";
import { useChat } from "./use-chat";
import { useFlip } from "./use-flip";
import { useListen } from "./use-listen";
import { useShow } from "./use-show";
import { useVoice } from "./use-voice";

const BOOTED_KEY = "jarvis:apresentado"; // sessionStorage: a apresentação já aconteceu nesta aba

function subscribeSession(onChange: () => void) {
  window.addEventListener("jarvis-storage", onChange);
  return () => window.removeEventListener("jarvis-storage", onChange);
}

/** Luz de status da barra superior. */
function Dot({ tone }: { tone: "green" | "off" | "red" | "cyan" }) {
  return (
    <span
      className={cn(
        "size-1.5 shrink-0 rounded-full",
        tone === "green" && "bg-hud-green",
        tone === "off" && "bg-gray-400",
        tone === "red" && "bg-hud-red",
        tone === "cyan" && "animate-pulse bg-hud-cyan",
      )}
    />
  );
}

/** Situação das fontes; aparece quando a apresentação termina. */
function StatusBar() {
  const { data, isSyncing, isSyncingNotion, startSync, run } = useDashboard();
  const busy = isSyncing || isSyncingNotion;

  const notion = !data.notion.configured
    ? { tone: "off" as const, text: "Notion desconectado" }
    : data.notion.error
      ? { tone: "red" as const, text: "Notion com erro" }
      : { tone: "green" as const, text: "Notion" };
  const gmail = !data.email.connected
    ? { tone: "off" as const, text: "Gmail desconectado" }
    : data.email.error
      ? { tone: "red" as const, text: "Gmail com erro" }
      : { tone: "green" as const, text: "Gmail" };
  const google = isSyncing
    ? { tone: "cyan" as const, text: run?.log.split("\n").at(-1)?.replace(/^\[[^\]]+\] /, "") ?? "Atualizando…" }
    : run?.status === "error"
      ? { tone: "red" as const, text: `Agenda com erro: ${run.error}` }
      : data.calendar.connected
        ? { tone: "green" as const, text: "Agenda" }
        : { tone: "off" as const, text: "Agenda desconectada" };

  return (
    <div className="jarvis-fade mb-6 flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-hud-cyan/10 pb-4">
      <span className="hud-glow font-display text-lg font-semibold tracking-[0.35em] text-hud-cyan">J.A.R.V.I.S.</span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-1 text-xs text-gray-600">
        {[notion, gmail].map((s) => (
          <Link key={s.text} href="/integracoes" className="flex items-center gap-2 hover:text-hud-cyan">
            <Dot tone={s.tone} /> {s.text}
          </Link>
        ))}
        <Link href="/integracoes" className="flex min-w-0 items-center gap-2 hover:text-hud-cyan">
          <Dot tone={google.tone} /> <span className="max-w-80 truncate">{google.text}</span>
        </Link>
      </div>
      <HudButton onClick={() => startSync("manual")} disabled={busy}>
        {busy ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
        {busy ? "Sincronizando" : "Sincronizar"}
      </HudButton>
    </div>
  );
}

const FULL = "md:col-span-2 xl:col-span-12";

/** Espaço de cada seção no layout final (12 colunas no desktop); o que está desligado não deixa buraco. */
function spanOf(id: SectionId, shown: SectionId[]) {
  const has = (other: SectionId) => shown.includes(other);
  switch (id) {
    case "nucleo":
      if (has("clima") && has("mercado")) return "md:col-span-2 xl:col-span-5";
      if (has("clima")) return "md:col-span-2 xl:col-span-7";
      return has("mercado") ? "md:col-span-2 xl:col-span-9" : FULL;
    case "clima":
      return has("mercado") ? "xl:col-span-4" : "md:col-span-2 xl:col-span-5";
    case "mercado":
      return has("clima") ? "xl:col-span-3" : "md:col-span-2 xl:col-span-3";
    case "tarefas":
      return has("agenda") ? "md:col-span-2 xl:col-span-7" : FULL;
    case "agenda":
      return has("tarefas") ? "md:col-span-2 xl:col-span-5" : FULL;
    case "email":
      return "md:col-span-2 xl:col-span-5";
    case "motivacao":
      return `${FULL} order-last`;
    default:
      return FULL;
  }
}

/** Central do Jarvis: a apresentação monta a tela, seção por seção. */
export function JarvisView() {
  const { data, allowAutoSync } = useDashboard();
  const voice = useVoice({ piperAvailable: data.voice.piper, model: data.voice.model });
  const [stage, capture] = useFlip<HTMLDivElement>();

  // null no servidor: até saber se já houve apresentação nesta aba, a tela fica vazia.
  const presented = useSyncExternalStore<boolean | null>(
    subscribeSession,
    () => readStored(BOOTED_KEY, "session") === "1",
    () => null,
  );
  const [bootGone, setBootGone] = useState(false);

  const show = useShow({ data, voice, capture, finished: presented === true });
  const { phase, pause, resume, finish, skip } = show;
  const chat = useChat({ voice, silent: false });
  const { ask, stop: stopChat } = chat;

  // --- Conversa: pausa a apresentação, responde e continua de onde parou -------
  const interrupted = useRef(false);
  const turn = useRef(0);

  const hold = useCallback(() => {
    turn.current++;
    if (phase === "running") interrupted.current = true;
    pause();
    stopChat();
  }, [pause, phase, stopChat]);

  const continueShow = useCallback(() => {
    if (!interrupted.current) return;
    interrupted.current = false;
    resume();
  }, [resume]);

  const handleAsk = useCallback(
    async (question: string) => {
      voice.unlock();
      hold();
      voice.sound("sent");
      const id = turn.current;
      const completed = await ask(question);
      // Um respiro antes de retomar; se vier outra pergunta nesse meio-tempo, espera por ela.
      if (completed) setTimeout(() => turn.current === id && continueShow(), 900);
    },
    [ask, continueShow, hold, voice],
  );

  const listener = useListen({
    onQuestion: (text) => void handleAsk(text),
    onListen: () => {
      voice.unlock();
      hold();
      voice.sound("listen");
    },
    onCancel: continueShow,
  });
  const { listen, listening, cancel: cancelListening } = listener;

  // --- Teclado -----------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, button, a, [contenteditable]") && e.key !== "Escape") return;
      if (phase === "idle") return;
      if (e.code === "Space") {
        e.preventDefault();
        if (listening) cancelListening();
        else listen();
      } else if (e.key === "ArrowRight" && phase === "running") skip();
      else if (e.key === "Escape") {
        if (listening) cancelListening();
        else if (phase === "running") finish();
        else stopChat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancelListening, finish, listen, listening, phase, skip, stopChat]);

  // --- Tela cheia durante a apresentação -----------------------------------------
  const presenting = presented === null || phase !== "done";
  useLayoutEffect(() => {
    document.documentElement.dataset.jarvis = presenting ? "show" : "";
    return () => {
      delete document.documentElement.dataset.jarvis;
    };
  }, [presenting]);

  useEffect(() => {
    if (phase !== "done") return;
    if (presented === false) writeStored(BOOTED_KEY, "1", "session");
    allowAutoSync();
  }, [allowAutoSync, phase, presented]);

  const start = (withVoice: boolean) => {
    if (withVoice) voice.unlock();
    show.start(withVoice);
    setTimeout(() => setBootGone(true), 800);
  };

  // --- Seções visíveis --------------------------------------------------------------
  const sections = [...new Set(show.visible.map(sectionOf))];
  const activeSection = phase === "done" || !show.active ? null : sectionOf(show.active);
  const alone = sections.length === 1 && phase !== "done";

  const content: Record<SectionId, React.ReactNode> = {
    nucleo: <CorePanel voice={voice} />,
    clima: <WeatherPanel />,
    mercado: <MarketsPanel />,
    tarefas: <MissionsPanel />,
    agenda: <AgendaPanel />,
    semana: <WeekPanel />,
    email: <EmailPanel />,
    noticias: (
      <NewsPanel
        topics={show.visible.map(topicOf).filter((t) => t !== null)}
        active={show.active && phase !== "done" ? topicOf(show.active) : null}
        summaries={show.summaries}
      />
    ),
    motivacao: <MotivationPanel lines={show.closing} />,
  };

  return (
    <>
      {presented === null && <div className="fixed inset-0 z-50 bg-black" />}
      {presented === false && !bootGone && <BootOverlay onStart={start} />}

      {phase === "done" && presented !== null && <StatusBar />}

      <div
        ref={stage}
        className={cn(
          "grid flex-1 grid-cols-1 content-start gap-5 md:grid-cols-2 xl:grid-cols-12",
          alone && "content-center",
        )}
      >
        {/* Enquanto a fala é escrita e ainda não há nada na tela */}
        {show.waiting && sections.length === 0 && (
          <div className="col-span-full flex justify-center" role="status" aria-label="Preparando">
            <span className="jarvis-seed" style={{ animationDelay: "600ms" }} />
          </div>
        )}

        {presented !== null &&
          sections.map((id) => (
            <div
              key={id}
              data-flip={id}
              className={cn(
                "jarvis-enter min-w-0 *:h-full transition-opacity duration-700",
                activeSection === id ? "order-first col-span-full mx-auto w-full max-w-5xl" : spanOf(id, sections),
                activeSection && activeSection !== id && "opacity-40 hover:opacity-100",
              )}
            >
              {content[id]}
            </div>
          ))}

        {/* O que não é narrado entra no fim */}
        {phase === "done" && presented !== null && (
          <>
            {data.ai.enabled && (
              <div data-flip="analise" className={cn("jarvis-enter min-w-0 *:h-full md:col-span-2", data.email.connected ? "xl:col-span-7" : "xl:col-span-12")}>
                <SuggestionPanel />
              </div>
            )}
            <div data-flip="areas" className="jarvis-enter min-w-0 *:h-full xl:col-span-4">
              <AreasPanel />
            </div>
            {data.tasks.backlogCount > 0 && (
              <div data-flip="backlog" className="jarvis-enter min-w-0 *:h-full xl:col-span-4">
                <BacklogPanel />
              </div>
            )}
            <div data-flip="notas" className={cn("jarvis-enter min-w-0 *:h-full", data.tasks.backlogCount > 0 ? "xl:col-span-4" : "xl:col-span-8")}>
              <NotesPanel />
            </div>
            {data.previousMeetings.length > 0 && (
              <div data-flip="anteriores" className="jarvis-enter min-w-0 *:h-full md:col-span-2 xl:col-span-12">
                <PreviousMeetingsPanel />
              </div>
            )}
          </>
        )}
      </div>

      {sections.length > 0 && presented !== null && (
        <Dock
          voice={voice}
          show={show}
          chat={chat}
          listener={listener}
          onAsk={(q) => void handleAsk(q)}
          onStopChat={() => {
            stopChat();
            interrupted.current = false;
          }}
        />
      )}
    </>
  );
}

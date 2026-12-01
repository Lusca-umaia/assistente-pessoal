"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { splitSentences } from "@/lib/speech-text";
import { cn } from "@/lib/utils";
import { type SectionId, sectionOf, topicOf } from "@/services/jarvis/steps";
import { useDashboard } from "@/features/dashboard/context";
import { BootOverlay } from "@/features/show/boot-overlay";
import { CorePanel } from "@/features/show/core-panel";
import { Dock } from "@/features/chat/dock";
import { readStored, writeStored } from "@/lib/hooks";
import {
  AgendaPanel,
  EmailPanel,
  MarketsPanel,
  MissionsPanel,
  MotivationPanel,
  NewsPanel,
  WeatherPanel,
  WeekPanel,
} from "./panels";
import { useChat } from "@/features/chat/use-chat";
import { useCommands } from "@/features/chat/use-commands";
import { useDesk } from "./use-desk";
import { useFlip } from "@/features/show/use-flip";
import { useListen } from "@/features/voice/use-listen";
import { useShow } from "@/features/show/use-show";
import { useVoice } from "@/features/voice/use-voice";
import { Workspace } from "./desk";

const BOOTED_KEY = "jarvis:apresentado"; // sessionStorage: a apresentação já aconteceu nesta aba

function subscribeSession(onChange: () => void) {
  window.addEventListener("jarvis-storage", onChange);
  return () => window.removeEventListener("jarvis-storage", onChange);
}

const FULL = "md:col-span-2 xl:col-span-12";

/** Lugar de cada seção na tela, que não é a ordem em que o Jarvis fala. */
const LAYOUT: SectionId[] = ["nucleo", "clima", "mercado", "tarefas", "agenda", "semana", "email", "noticias", "motivacao"];

/** Espaço de cada seção já apresentada (12 colunas no desktop); o que está desligado não deixa buraco. */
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

/** Central do Jarvis: a apresentação, seção por seção, e depois a mesa de trabalho. */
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
  const desk = useDesk();
  const chat = useChat({ voice, silent: false, onProposal: desk.proposal.open });
  const { ask, answer, stop: stopChat } = chat;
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

  const { closing, setDrawer } = desk;
  const { start: startClosing } = closing;
  /** Abre o fechamento do dia e conta o resumo. */
  const openClosing = useCallback(async () => {
    voice.unlock();
    hold();
    interrupted.current = false;
    if (phase !== "done") finish();
    setDrawer(null);
    const id = turn.current;
    const text = await startClosing();
    if (text && turn.current === id) void voice.say(splitSentences(text));
  }, [finish, hold, phase, setDrawer, startClosing, voice]);

  const { parse, runCommand } = useCommands({ desk, show, openClosing: () => void openClosing() });

  const handleAsk = useCallback(
    async (question: string) => {
      voice.unlock();
      const intent = parse(question);
      // "Continua" depende de a apresentação estar pausada: não mexe nela antes.
      if (intent?.kind !== "command" || intent.command.type !== "resume") hold();
      voice.sound("sent");
      const id = turn.current;

      const outcome = intent ? await runCommand(intent) : { kind: "chat" as const };
      if (turn.current !== id) return; // falou outra coisa enquanto executava
      if (outcome.kind === "silent") {
        interrupted.current = false;
        return;
      }
      if (outcome.kind === "reply" && outcome.stay) interrupted.current = false;

      const completed = await (outcome.kind === "reply" ? answer(question, outcome.text) : ask(question));
      if (outcome.kind === "reply") outcome.after?.();
      // Um respiro antes de retomar; se vier outra pergunta nesse meio-tempo, espera por ela.
      if (completed) setTimeout(() => turn.current === id && continueShow(), 900);
    },
    [answer, ask, continueShow, hold, parse, runCommand, voice],
  );

  const { close: dropClosing } = closing;
  const closeClosing = useCallback(() => {
    stopChat();
    dropClosing();
  }, [dropClosing, stopChat]);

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
  const shown = new Set(show.visible.map(sectionOf));
  const sections = LAYOUT.filter((id) => shown.has(id));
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

        {/* Depois da apresentação, as seções se recolhem na mesa de trabalho */}
        {presented !== null && phase === "done" && <Workspace voice={voice} desk={desk} summaries={show.summaries} onOpenClosing={() => void openClosing()} onCloseClosing={closeClosing} />}

        {presented !== null &&
          phase !== "done" &&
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

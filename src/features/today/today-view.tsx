"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dock } from "@/features/chat/dock";
import { useChat } from "@/features/chat/use-chat";
import { useCommands } from "@/features/chat/use-commands";
import { useDashboard } from "@/features/dashboard/context";
import { BootOverlay } from "@/features/show/boot-overlay";
import { ShowSection } from "@/features/show/sections";
import { useFlip } from "@/features/show/use-flip";
import { useShow } from "@/features/show/use-show";
import { useListen } from "@/features/voice/use-listen";
import { useVoice } from "@/features/voice/use-voice";
import { readStored, writeStored } from "@/lib/hooks";
import { splitSentences } from "@/lib/speech-text";
import { cn } from "@/lib/utils";
import { type SectionId, sectionOf } from "@/services/jarvis/steps";
import { Desk } from "./desk";
import { useDesk } from "./use-desk";

/** A apresentação já aconteceu nesta aba do navegador. */
const PRESENTED_KEY = "jarvis:apresentado";

function subscribeSession(onChange: () => void) {
  window.addEventListener("jarvis-storage", onChange);
  return () => window.removeEventListener("jarvis-storage", onChange);
}

/** Lugar de cada seção na tela, que não é a ordem em que o Jarvis fala. */
const LAYOUT: SectionId[] = ["nucleo", "clima", "mercado", "tarefas", "agenda", "semana", "email", "noticias", "motivacao"];
const HALF: SectionId[] = ["tarefas", "agenda"];

/** A apresentação do dia e, depois dela, a mesa de trabalho. */
export function TodayView() {
  const { data, allowAutoSync } = useDashboard();
  const voice = useVoice({ piperAvailable: data.voice.piper, model: data.voice.model });
  const [stage, capture] = useFlip<HTMLDivElement>();

  // null no servidor: até saber se já houve apresentação nesta aba, a tela fica vazia.
  const presented = useSyncExternalStore<boolean | null>(
    subscribeSession,
    () => readStored(PRESENTED_KEY, "session") === "1",
    () => null,
  );
  const [bootGone, setBootGone] = useState(false);

  const show = useShow({ data, voice, capture, finished: presented === true });
  const { phase, pause, resume, finish, skip } = show;
  const desk = useDesk();
  const chat = useChat({ voice, silent: false, onProposal: desk.proposal.open });
  const { ask, answer, stop: stopChat } = chat;

  // Falar com o Jarvis pausa a apresentação, que continua de onde parou.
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
  const { start: startClosing, close: dropClosing } = closing;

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

  const closeClosing = useCallback(() => {
    stopChat();
    dropClosing();
  }, [dropClosing, stopChat]);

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

  const listener = useListen({
    installed: data.voice.listener,
    onQuestion: (text) => void handleAsk(text),
    onListen: () => {
      voice.unlock();
      hold();
      voice.sound("listen");
    },
    onCancel: continueShow,
  });
  const { listen, listening, cancel: cancelListening } = listener;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest?.("input, textarea, select, button, a, [contenteditable]") && e.key !== "Escape") return;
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

  // A apresentação ocupa a tela toda.
  const presenting = presented === null || phase !== "done";
  useLayoutEffect(() => {
    document.documentElement.dataset.jarvis = presenting ? "show" : "";
    return () => {
      delete document.documentElement.dataset.jarvis;
    };
  }, [presenting]);

  useEffect(() => {
    if (phase !== "done") return;
    if (presented === false) writeStored(PRESENTED_KEY, "1", "session");
    allowAutoSync();
  }, [allowAutoSync, phase, presented]);

  const start = (withVoice: boolean) => {
    if (withVoice) voice.unlock();
    show.start(withVoice);
    setTimeout(() => setBootGone(true), 800);
  };

  const shown = new Set(show.visible.map(sectionOf));
  const sections = LAYOUT.filter((id) => shown.has(id));
  const active = show.active && phase !== "done" ? sectionOf(show.active) : null;
  const alone = sections.length === 1;

  return (
    <>
      {presented === null && <div className="fixed inset-0 z-50 bg-black" />}
      {presented === false && !bootGone && <BootOverlay onStart={start} />}

      <div ref={stage} className={cn("flex-1", phase !== "done" && "grid grid-cols-1 content-start gap-12 pt-10 md:grid-cols-2", phase !== "done" && alone && "content-center")}>
        {show.waiting && sections.length === 0 && (
          <div className="col-span-full flex justify-center" role="status" aria-label="Preparando">
            <span className="seed" style={{ animationDelay: "600ms" }} />
          </div>
        )}

        {presented !== null && phase === "done" && (
          <Desk voice={voice} desk={desk} summaries={show.summaries} onOpenClosing={() => void openClosing()} onCloseClosing={closeClosing} />
        )}

        {presented !== null &&
          phase !== "done" &&
          sections.map((id) => (
            <div
              key={id}
              data-flip={id}
              className={cn(
                "open-from-line min-w-0 transition-opacity duration-700",
                active === id ? "order-first col-span-full" : HALF.includes(id) ? "" : "col-span-full",
                active && active !== id && "opacity-30 hover:opacity-100",
              )}
            >
              <ShowSection id={id} voice={voice} visible={show.visible} active={show.active} summaries={show.summaries} closing={show.closing} />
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

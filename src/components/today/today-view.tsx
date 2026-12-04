"use client";

import { useCallback, useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Dock } from "@/components/chat/dock";
import { TODAY_REQUEST_KEY, type TodayRequest } from "@/hooks/use-commands";
import { useAssistant, useSpeaker } from "@/hooks/use-assistant";
import { useDashboard } from "@/context/dashboard-context";
import { BootOverlay } from "@/components/show/boot-overlay";
import { ShowSection } from "@/components/show/sections";
import { useFlip } from "@/hooks/use-flip";
import { useShow } from "@/hooks/use-show";
import { readStored, writeStored } from "@/hooks";
import { cn } from "@/utils/cn";
import { type SectionId, sectionOf } from "@/lib/jarvis/steps";
import { Desk } from "./desk";
import { useDesk } from "@/hooks/use-desk";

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
  const speaker = useSpeaker();
  const { voice, live } = speaker;
  const [stage, capture] = useFlip<HTMLDivElement>();

  // null no servidor: até saber se já houve apresentação nesta aba, a tela fica vazia.
  const presented = useSyncExternalStore<boolean | null>(
    subscribeSession,
    () => readStored(PRESENTED_KEY, "session") === "1",
    () => null,
  );
  const [bootGone, setBootGone] = useState(false);

  const show = useShow({ data, voice, capture, finished: presented === true });
  const { phase } = show;
  const desk = useDesk();
  const assistant = useAssistant({ speaker, desk, show });
  const { chat, openClosing } = assistant;

  const { stop: stopChat } = chat;
  const { close: dropClosing } = desk.closing;
  const closeClosing = useCallback(() => {
    stopChat();
    dropClosing();
  }, [dropClosing, stopChat]);

  // Pedido feito em outra seção (abrir uma gaveta, fechar o dia): cumpre quando a mesa aparece.
  const { setDrawer } = desk;
  const { restart } = show;
  useEffect(() => {
    if (presented === null) return;
    const request = readStored(TODAY_REQUEST_KEY, "session") as TodayRequest | "" | null;
    if (!request) return;
    if (request === "apresentacao") {
      writeStored(TODAY_REQUEST_KEY, "", "session");
      // Sem apresentação ainda nesta aba, ela já vai começar.
      if (presented) restart();
      return;
    }
    // Veio para ver uma coisa só: vai direto para a mesa, sem a apresentação.
    if (!presented) return writeStored(PRESENTED_KEY, "1", "session");
    if (phase !== "done") return;
    writeStored(TODAY_REQUEST_KEY, "", "session");
    if (request === "fechamento") void openClosing();
    else setDrawer(request);
  }, [openClosing, phase, presented, restart, setDrawer]);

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
    if (withVoice && live.wanted) live.start();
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
              {active === id && show.highlight && (
                <p key={show.active} aria-live="polite" className="appear wide mb-6 text-4xl leading-none text-balance text-ink sm:text-6xl">
                  {show.highlight}
                </p>
              )}
              <ShowSection
                id={id}
                voice={voice}
                visible={show.visible}
                active={show.active}
                summaries={show.summaries}
                closing={show.closing}
                quote={show.quote}
                heard={active === id ? show.heard : null}
              />
            </div>
          ))}
      </div>

      {sections.length > 0 && presented !== null && (
        <Dock
          voice={voice}
          show={show}
          chat={chat}
          listener={assistant.listener}
          live={live}
          onLive={assistant.toggleLive}
          onAsk={(q) => void assistant.ask(q)}
          onStopChat={assistant.stopAnswer}
        />
      )}
    </>
  );
}

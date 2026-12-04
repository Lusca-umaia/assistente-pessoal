"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dock } from "@/components/chat/dock";
import { useChat } from "@/hooks/use-chat";
import { useCommands } from "@/hooks/use-commands";
import { useDashboard } from "@/context/dashboard-context";
import { type Live, useLive } from "@/hooks/use-live";
import { BootOverlay } from "@/components/show/boot-overlay";
import { ShowSection } from "@/components/show/sections";
import { useFlip } from "@/hooks/use-flip";
import { useShow } from "@/hooks/use-show";
import { useListen } from "@/hooks/use-listen";
import { type Voice, useVoice } from "@/hooks/use-voice";
import { readStored, writeStored } from "@/hooks";
import { splitSentences } from "@/utils/speech-text";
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

type LiveHandlers = Parameters<typeof useLive>[1];

/** Com a conversa ao vivo aberta, quem fala é o Gemini; o resto da voz continua igual. */
function speakerFor(voice: Voice, live: Live): Voice {
  // A voz do Google vem primeiro: se ela deve ser usada e ainda não abriu, abre ao falar.
  if (!live.on && !live.wanted) return voice;
  return {
    ...voice,
    speaking: voice.speaking || live.speaking,
    say: async (lines, onLine) => {
      const all: string[] = [];
      for await (const line of lines) all.push(line);
      // Não abriu (encerrada pela pessoa ou com falha): fala com a voz deste computador.
      if (!live.on && !live.start()) return voice.say(all, onLine);
      return live.read(all, onLine);
    },
    stop: () => {
      voice.stop();
      live.silence();
    },
    warm: () => {},
  };
}

/** A apresentação do dia e, depois dela, a mesa de trabalho. */
export function TodayView() {
  const { data, allowAutoSync } = useDashboard();
  const ownVoice = useVoice({ piperAvailable: data.voice.piper, model: data.voice.model });
  // Os eventos da conversa ao vivo dependem do que vem abaixo; são ligados no fim.
  const liveEvents = useRef<LiveHandlers | null>(null);
  const live = useLive(ownVoice, {
    onUserSpeech: () => liveEvents.current?.onUserSpeech(),
    onHeard: (text) => liveEvents.current?.onHeard(text) ?? false,
    onAnswerEnd: () => liveEvents.current?.onAnswerEnd(),
    onTool: async (name, args, seesPrivate) => (await liveEvents.current?.onTool(name, args, seesPrivate)) ?? "Indisponível.",
    onDropped: () => liveEvents.current?.onDropped(),
  }, data.voice.google);
  const voice = speakerFor(ownVoice, live);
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
  const { ask, answer, consult, stop: stopChat } = chat;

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

  const { parse, runCommand, runTool } = useCommands({ desk, show, openClosing: () => void openClosing() });

  const handleAsk = useCallback(
    async (question: string) => {
      voice.unlock();
      const intent = parse(question);
      // "Continua" depende de a apresentação estar pausada: não mexe nela antes.
      if (intent?.kind !== "command" || intent.command.type !== "resume") hold();
      voice.sound("sent");
      let id = turn.current;

      const outcome = intent ? await runCommand(intent) : { kind: "chat" as const };
      if (turn.current !== id) return; // falou outra coisa enquanto executava
      if (outcome.kind === "silent") {
        interrupted.current = false;
        return;
      }
      if (outcome.kind === "reply" && outcome.stay) interrupted.current = false;

      // A voz do Google vem primeiro: a pergunta abre a conversa ao vivo, se ainda não estiver aberta.
      const viaLive = live.on || live.wanted;
      if (viaLive && outcome.kind === "chat") {
        if (!live.on) live.start();
        // A resposta vem com a voz do Gemini; ao terminar, a apresentação segue.
        if (await live.ask(question)) return;
        // A conversa não abriu ou caiu: a pergunta segue pelo chat, com a voz deste computador.
        id = ++turn.current;
      }
      const completed = await (outcome.kind !== "reply" ? ask(question) : viaLive ? voice.say([outcome.text]) : answer(question, outcome.text));
      if (outcome.kind === "reply") outcome.after?.();
      // Um respiro antes de retomar; se vier outra pergunta nesse meio-tempo, espera por ela.
      if (completed) setTimeout(() => turn.current === id && continueShow(), 900);
    },
    [answer, ask, continueShow, hold, live, parse, runCommand, voice],
  );

  /** O que foi dito na conversa ao vivo e é comando: executa aqui, por regra. */
  const runSpoken = useCallback(
    async (text: string, intent: NonNullable<ReturnType<typeof parse>>) => {
      const id = turn.current;
      const outcome = await runCommand(intent);
      if (turn.current !== id) return;
      if (outcome.kind === "silent") {
        interrupted.current = false;
        return;
      }
      if (outcome.kind === "chat") return live.ask(text);
      if (outcome.stay) interrupted.current = false;
      const completed = await voice.say([outcome.text]);
      outcome.after?.();
      if (completed) setTimeout(() => turn.current === id && continueShow(), 900);
    },
    [continueShow, live, runCommand, voice],
  );

  /** Consultas da conversa ao vivo em andamento: até a resposta ser falada, a apresentação espera. */
  const consulting = useRef(0);

  // Ao sair da conversa ao vivo, a apresentação segue com a voz de sempre (a do próximo render).
  const resumeLater = useRef(continueShow);
  useEffect(() => {
    resumeLater.current = continueShow;
  });
  const leaveLive = useCallback(() => {
    hold();
    // Se uma pergunta seguir pelo chat nesse meio-tempo, é ela que retoma ao terminar.
    const id = turn.current;
    setTimeout(() => turn.current === id && resumeLater.current(), 300);
  }, [hold]);

  useEffect(() => {
    liveEvents.current = {
      onDropped: leaveLive,
      onUserSpeech: () => {
        ownVoice.unlock();
        hold();
      },
      onHeard: (text) => {
        const intent = parse(text);
        if (!intent) return false;
        void runSpoken(text, intent);
        return true;
      },
      onAnswerEnd: () => {
        if (consulting.current > 0) return;
        const id = turn.current;
        setTimeout(() => turn.current === id && consulting.current === 0 && continueShow(), 900);
      },
      onTool: async (name, args, seesPrivate) => {
        if (name === "consultar_central") {
          const question = String(args.pergunta ?? "").trim();
          if (!question) return "Faltou a pergunta.";
          consulting.current++;
          try {
            const result = await consult(question);
            if (result.error) return `Não deu para consultar: ${result.text}`;
            // E-mails e o que a pessoa guardou aqui só vão para o Google se ela permitiu.
            if (result.private && !seesPrivate) return "A resposta tem dados particulares e ficou escrita na tela. Diga só que está lá, sem adivinhar o conteúdo.";
            return result.text ? `Fale isto agora, com as suas palavras e em até 3 frases: ${result.text}` : "A central não encontrou nada. Diga isso.";
          } finally {
            consulting.current--;
          }
        }
        // Tarefas com campos tipados; o resto chega como frase e passa pela regra.
        const typed = await runTool(name, args);
        const intent = typed ? null : parse(String(args.frase ?? ""));
        if (!typed && !intent) return "Isso não é um comando conhecido. Responda como conversa.";
        const outcome = typed ?? (await runCommand(intent!));
        if (outcome.kind === "chat") return "Não deu para executar como comando. Responda como conversa.";
        if (outcome.kind === "silent") {
          interrupted.current = false;
          return "Feito.";
        }
        if (outcome.stay) interrupted.current = false;
        outcome.after?.();
        return outcome.text;
      },
    };
  });

  const listener = useListen({
    installed: data.voice.listener,
    suspended: live.on,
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
        if (live.on) return; // ao vivo, o microfone já está aberto
        e.preventDefault();
        if (live.wanted && !listening) {
          voice.unlock();
          live.start(); // a voz do Google vem primeiro, e ela ouve o tempo todo
        } else if (listening) cancelListening();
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
  }, [cancelListening, finish, listen, listening, live, phase, skip, stopChat, voice]);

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
          listener={listener}
          live={live}
          onLive={() => {
            ownVoice.unlock();
            if (!live.on) return live.start(true);
            leaveLive();
            live.stop();
          }}
          onAsk={(q) => void handleAsk(q)}
          onStopChat={() => {
            stopChat();
            live.silence();
            interrupted.current = false;
          }}
        />
      )}
    </>
  );
}

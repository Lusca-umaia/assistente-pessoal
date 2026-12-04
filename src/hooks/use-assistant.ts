"use client";

import { useCallback, useEffect, useRef } from "react";
import { useChat } from "@/hooks/use-chat";
import { useCommands } from "@/hooks/use-commands";
import { useDashboard } from "@/context/dashboard-context";
import { type Live, useLive } from "@/hooks/use-live";
import { useListen } from "@/hooks/use-listen";
import { type Voice, useVoice } from "@/hooks/use-voice";
import type { Desk } from "@/hooks/use-desk";
import type { Show } from "@/hooks/use-show";
import { splitSentences } from "@/utils/speech-text";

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

/** A voz do Jarvis: a deste computador e, quando ligada, a conversa ao vivo com o Gemini. */
export function useSpeaker() {
  const { data } = useDashboard();
  const ownVoice = useVoice({ piperAvailable: data.voice.piper, model: data.voice.model });
  // Os eventos da conversa ao vivo dependem da conversa; quem liga é useAssistant.
  const eventsRef = useRef<LiveHandlers | null>(null);
  const live = useLive(
    ownVoice,
    {
      onUserSpeech: () => eventsRef.current?.onUserSpeech(),
      onHeard: (text) => eventsRef.current?.onHeard(text) ?? false,
      onAnswerEnd: () => eventsRef.current?.onAnswerEnd(),
      onTool: async (name, args, seesPrivate) => (await eventsRef.current?.onTool(name, args, seesPrivate)) ?? "Indisponível.",
      onDropped: () => eventsRef.current?.onDropped(),
    },
    data.voice.google,
  );
  return { ownVoice, live, voice: speakerFor(ownVoice, live), eventsRef };
}

export type Speaker = ReturnType<typeof useSpeaker>;

/**
 * Falar e escrever com o Jarvis em qualquer seção: perguntas, comandos, propostas de
 * tarefas e a conversa ao vivo. Sem `show` (fora da tela Hoje), não há apresentação a
 * pausar, e o que só existe na tela Hoje é levado para lá.
 */
export function useAssistant({ speaker, desk, show }: { speaker: Speaker; desk: Desk; show: Show | null }) {
  const { data } = useDashboard();
  const { ownVoice, live, voice, eventsRef } = speaker;
  const chat = useChat({ voice, silent: false, onProposal: desk.proposal.open });
  const { ask, answer, consult, stop: stopChat } = chat;
  const phase = show?.phase ?? "done";
  const pause = show?.pause;
  const resume = show?.resume;
  const finish = show?.finish;
  const skip = show?.skip;

  // Falar com o Jarvis pausa a apresentação, que continua de onde parou.
  const interrupted = useRef(false);
  const turn = useRef(0);

  const hold = useCallback(() => {
    turn.current++;
    if (phase === "running") interrupted.current = true;
    pause?.();
    stopChat();
  }, [pause, phase, stopChat]);

  const continueShow = useCallback(() => {
    if (!interrupted.current) return;
    interrupted.current = false;
    resume?.();
  }, [resume]);

  const { setDrawer, closing } = desk;
  const { start: startClosing } = closing;

  const openClosing = useCallback(async () => {
    voice.unlock();
    hold();
    interrupted.current = false;
    if (phase !== "done") finish?.();
    setDrawer(null);
    const id = turn.current;
    const text = await startClosing();
    if (text && turn.current === id) void voice.say(splitSentences(text));
  }, [finish, hold, phase, setDrawer, startClosing, voice]);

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
    eventsRef.current = {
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

  // Barra de espaço fala com o Jarvis; Esc interrompe. Com a apresentação, → pula a seção.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest?.("input, textarea, select, button, a, [contenteditable], [role=dialog]") && e.key !== "Escape") return;
      if (phase === "idle") return;
      if (e.code === "Space") {
        if (live.on) return; // ao vivo, o microfone já está aberto
        e.preventDefault();
        if (live.wanted && !listening) {
          voice.unlock();
          live.start(); // a voz do Google vem primeiro, e ela ouve o tempo todo
        } else if (listening) cancelListening();
        else listen();
      } else if (e.key === "ArrowRight" && phase === "running") skip?.();
      else if (e.key === "Escape") {
        if (listening) cancelListening();
        else if (phase === "running") finish?.();
        else stopChat();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cancelListening, finish, listen, listening, live, phase, skip, stopChat, voice]);

  /** Liga ou desliga a conversa ao vivo. */
  const toggleLive = useCallback(() => {
    ownVoice.unlock();
    if (!live.on) {
      live.start(true);
      return;
    }
    leaveLive();
    live.stop();
  }, [leaveLive, live, ownVoice]);

  /** Interrompe a resposta, falada ou escrita. */
  const stopAnswer = useCallback(() => {
    stopChat();
    live.silence();
    interrupted.current = false;
  }, [live, stopChat]);

  return { chat, listener, ask: handleAsk, openClosing, toggleLive, stopAnswer };
}

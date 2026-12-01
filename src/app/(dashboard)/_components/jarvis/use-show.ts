"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BriefingStep } from "@/services/jarvis/briefing";
import { CLOSING_LINES, type StepId, stepsFor } from "@/services/jarvis/steps";
import type { DashboardData } from "../../types";
import type { Voice } from "./use-voice";

/**
 * - idle: ainda não começou (tela vazia)
 * - running: o Jarvis está apresentando
 * - paused: interrompido por uma pergunta; continua de onde parou
 * - done: todas as seções na tela
 */
export type ShowPhase = "idle" | "running" | "paused" | "done";

const REVEAL_MS = 700; // tempo da animação de entrada antes de falar
const BREATH_MS = 350; // respiro entre seções

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchBriefing(): Promise<BriefingStep[]> {
  const response = await fetch("/api/jarvis/script");
  if (!response.ok) throw new Error(`Roteiro indisponível (${response.status}).`);
  return response.json();
}

interface Options {
  data: DashboardData;
  voice: Voice;
  /** Guarda as posições antes de cada mudança de layout. */
  capture: () => void;
  /** Já apresentado nesta aba: começa com tudo na tela. */
  finished: boolean;
}

/**
 * Conduz a apresentação: busca o roteiro, mostra uma seção por vez e fala
 * as frases dela. Uma pergunta no meio pausa; "continua" retoma da mesma frase.
 */
export function useShow({ data, voice, capture, finished }: Options) {
  const steps = useMemo(() => stepsFor(data), [data]);
  const [phase, setPhase] = useState<ShowPhase>("idle");
  const [visible, setVisible] = useState<StepId[]>([]);
  const [active, setActive] = useState<StepId | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [caption, setCaption] = useState<string | null>(null);

  const run = useRef(0); // muda a cada início/parada: cancela o laço anterior
  const briefing = useRef<Promise<BriefingStep[]> | null>(null);
  const position = useRef({ step: 0, line: 0 });

  // O roteiro começa a ser preparado quando a página abre: a abertura escrita
  // pela IA pode levar alguns segundos, e assim o clique em "Iniciar" não espera.
  useEffect(() => {
    if (finished || briefing.current) return;
    briefing.current = fetchBriefing();
    briefing.current.catch(() => {}); // o erro é tratado quando a apresentação começa
  }, [finished]);

  const finish = useCallback(() => {
    run.current++;
    voice.stop();
    capture();
    setVisible(steps);
    setActive(null);
    setCaption(null);
    setWaiting(false);
    setPhase("done");
  }, [capture, steps, voice]);

  const present = useCallback(
    async (fromStep: number, fromLine: number) => {
      const id = ++run.current;
      const isCurrent = () => run.current === id;
      setPhase("running");

      briefing.current ??= fetchBriefing();
      setWaiting(true);
      let all: BriefingStep[];
      try {
        all = await briefing.current;
      } catch (error) {
        console.warn("[apresentação]", error);
        briefing.current = null; // tenta de novo na próxima vez
        if (isCurrent()) finish();
        return;
      }
      if (!isCurrent()) return;
      setWaiting(false);

      for (let i = fromStep; i < all.length; i++) {
        const { step, lines } = all[i];
        const startLine = i === fromStep ? fromLine : 0;
        position.current = { step: i, line: startLine };
        voice.warm(lines.slice(startLine, startLine + 2)); // voz local: sintetiza antes de precisar

        if (startLine === 0) {
          capture();
          setVisible((list) => (list.includes(step) ? list : [...list, step]));
          setActive(step);
          voice.sound("reveal", i);
          window.scrollTo({ top: 0, behavior: "smooth" });
          await wait(REVEAL_MS);
          if (!isCurrent()) return;
        }

        const completed = await voice.say(lines.slice(startLine), (text, k) => {
          position.current = { step: i, line: startLine + k };
          setCaption(text);
        });
        if (!completed || !isCurrent()) return;
        await wait(BREATH_MS);
        if (!isCurrent()) return;
      }

      voice.sound("done");
      finish();
    },
    [capture, finish, voice],
  );

  /** Com voz, apresenta seção por seção; sem voz, mostra tudo de uma vez. */
  const start = useCallback(
    (withVoice: boolean) => {
      setVisible([]);
      setActive(null);
      setCaption(null);
      if (withVoice) void present(0, 0);
      else finish();
    },
    [finish, present],
  );

  /** Recomeça do zero, com o roteiro atualizado. */
  const restart = useCallback(() => {
    run.current++;
    voice.stop();
    briefing.current = null;
    start(true);
  }, [start, voice]);

  const pause = useCallback(() => {
    run.current++;
    voice.stop();
    setCaption(null);
    setWaiting(false);
    setPhase((p) => (p === "running" ? "paused" : p));
  }, [voice]);

  const resume = useCallback(() => void present(position.current.step, position.current.line), [present]);

  const skip = useCallback(() => {
    const next = position.current.step + 1;
    voice.stop();
    if (next >= steps.length) finish();
    else void present(next, 0);
  }, [finish, present, steps.length, voice]);

  // Saiu da página no meio: encerra o laço.
  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );

  const current: ShowPhase = finished && phase === "idle" ? "done" : phase;

  return {
    phase: current,
    visible: current === "done" ? steps : visible,
    active,
    waiting,
    caption,
    closing: CLOSING_LINES,
    start,
    restart,
    pause,
    resume,
    skip,
    finish,
  };
}

export type Show = ReturnType<typeof useShow>;

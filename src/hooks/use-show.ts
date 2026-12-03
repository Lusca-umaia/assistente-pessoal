"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { orderSteps } from "@/lib/jarvis/order";
import { sectionOf, type StepId, type StepScript, type StoicQuote } from "@/lib/jarvis/steps";
import type { DashboardData } from "@/@types/dashboard";
import type { Voice } from "@/hooks/use-voice";
import { getStepScript } from "@/services/internal/jarvis";

/**
 * - idle: ainda não começou (tela vazia)
 * - running: o Jarvis está apresentando
 * - paused: interrompido por uma pergunta; continua de onde parou
 * - done: todas as seções na tela
 */
type ShowPhase = "idle" | "running" | "paused" | "done";

const REVEAL_MS = 700; // tempo da animação de entrada antes de falar
const BREATH_MS = 350; // respiro entre seções
const SILENT_MS = 420; // intervalo entre seções quando não há voz
const GREETING_MAX_AGE_MS = 2 * 60_000; // a saudação traz o horário

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchScript(step: StepId, order: StepId[]): Promise<StepScript> {
  try {
    return await getStepScript(step, order);
  } catch (error) {
    console.warn(`[roteiro] ${step}:`, error);
    return { lines: [], summaries: {}, source: "reserva" };
  }
}

/** O que já foi dito da parte em cena: a tela mostra os itens conforme são citados. */
export interface Heard {
  step: StepId;
  /** Tudo o que foi dito desta parte até agora, a fala atual inclusive. */
  said: string;
  /** A fala atual. */
  line: string;
  /** Chegou à última fala: tudo pode estar na tela. */
  done: boolean;
}

interface Options {
  data: DashboardData;
  voice: Voice;
  /** Guarda as posições antes de cada mudança de layout. */
  capture: () => void;
  /** Já apresentado nesta aba: começa com tudo na tela. */
  finished: boolean;
}

/** Conduz a apresentação: uma seção por vez, com a fala escrita pela IA, na ordem que o dia pede. */
export function useShow({ data, voice, capture, finished }: Options) {
  const steps = useMemo(() => orderSteps(data, new Date()), [data]);
  const [phase, setPhase] = useState<ShowPhase>("idle");
  const [visible, setVisible] = useState<StepId[]>([]);
  const [active, setActive] = useState<StepId | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [caption, setCaption] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<Record<string, string>>({});
  const [closing, setClosing] = useState<string[]>([]);
  const [quote, setQuote] = useState<StoicQuote | null>(null);
  const [highlight, setHighlight] = useState<{ step: StepId; text: string } | null>(null);
  const [heard, setHeard] = useState<Heard | null>(null);

  const run = useRef(0);
  const position = useRef({ step: 0, line: 0 });
  const scripts = useRef(new Map<StepId, Promise<StepScript>>());
  const greetingAt = useRef(0);
  // A voz pode mudar no meio da apresentação (a conversa ao vivo termina de abrir, ou cai):
  // cada fala usa a voz do momento, não a do início.
  const speaker = useRef(voice);
  useEffect(() => {
    speaker.current = voice;
  });

  const scriptFor = useCallback((step: StepId) => {
    const current = scripts.current.get(step);
    if (current) return current;
    const job = fetchScript(step, steps);
    if (step === "nucleo") greetingAt.current = Date.now();
    scripts.current.set(step, job);
    return job;
  }, [steps]);

  /** Guarda o que a fala traz para a tela: resumos das notícias e a mensagem final. */
  const keep = useCallback((step: StepId, script: StepScript) => {
    if (Object.keys(script.summaries).length) setSummaries((all) => ({ ...all, ...script.summaries }));
    if (step === "motivacao") {
      // A frase do estoico é a última fala; na tela, ela fica à parte.
      setClosing(script.quote ? script.lines.slice(0, -1) : script.lines);
      setQuote(script.quote ?? null);
    }
  }, []);

  // Escreve as falas com antecedência, uma por vez, enquanto a pessoa ainda não começou.
  useEffect(() => {
    if (finished || phase !== "idle") return;
    let alive = true;
    void (async () => {
      for (const step of steps) {
        if (!alive) return;
        await scriptFor(step);
      }
    })();
    return () => {
      alive = false;
    };
  }, [finished, phase, scriptFor, steps]);

  const finish = useCallback(() => {
    run.current++;
    voice.stop();
    capture();
    setVisible(steps);
    setActive(null);
    setCaption(null);
    setHeard(null);
    setHighlight(null);
    setWaiting(false);
    setPhase("done");
  }, [capture, steps, voice]);

  const reveal = useCallback(
    (step: StepId, index: number) => {
      capture();
      setVisible((list) => (list.includes(step) ? list : [...list, step]));
      setActive(step);
      // Mais um tema dentro do noticiário é um detalhe; uma seção nova é um evento.
      const isDetail = step.startsWith("noticias:") && index > 0 && sectionOf(steps[index - 1]) === "noticias";
      voice.sound(isDetail ? "detail" : "reveal", index);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [capture, steps, voice],
  );

  const present = useCallback(
    async (fromStep: number, fromLine: number) => {
      const id = ++run.current;
      const isCurrent = () => run.current === id;
      setPhase("running");

      for (let i = fromStep; i < steps.length; i++) {
        const step = steps[i];
        const startLine = i === fromStep ? fromLine : 0;
        position.current = { step: i, line: startLine };

        setWaiting(true);
        const script = await scriptFor(step);
        if (!isCurrent()) return;
        setWaiting(false);
        keep(step, script);
        setHighlight(script.highlight ? { step, text: script.highlight } : null);
        const last = script.lines.length - 1;
        setHeard({ step, said: script.lines.slice(0, startLine).join(" "), line: "", done: startLine > last });
        speaker.current.warm(script.lines.slice(startLine, startLine + 2));

        // Adianta o próximo passo enquanto este é apresentado.
        const following = steps[i + 1];
        if (following) void scriptFor(following).then((s) => isCurrent() && speaker.current.warm(s.lines.slice(0, 1)));

        if (startLine === 0) {
          reveal(step, i);
          await wait(REVEAL_MS);
          if (!isCurrent()) return;
        }

        const completed = await speaker.current.say(script.lines.slice(startLine), (text, k) => {
          position.current = { step: i, line: startLine + k };
          setCaption(text);
          setHeard({ step, said: script.lines.slice(0, startLine + k + 1).join(" "), line: text, done: startLine + k >= last });
        });
        if (!completed || !isCurrent()) return;
        setHeard({ step, said: script.lines.join(" "), line: "", done: true });
        await wait(BREATH_MS);
        if (!isCurrent()) return;
      }

      speaker.current.sound("done");
      finish();
    },
    [finish, keep, reveal, scriptFor, steps],
  );

  /** Mostra as seções em sequência, sem fala nem som. */
  const presentSilently = useCallback(async () => {
    const id = ++run.current;
    setPhase("running");
    for (const step of steps) {
      capture();
      setVisible((list) => [...list, step]);
      await wait(SILENT_MS);
      if (run.current !== id) return;
    }
    finish();
  }, [capture, finish, steps]);

  const start = useCallback(
    (withVoice: boolean) => {
      setVisible([]);
      setActive(null);
      setCaption(null);
      setHeard(null);
      setHighlight(null);
      if (Date.now() - greetingAt.current > GREETING_MAX_AGE_MS) scripts.current.delete("nucleo");
      void (withVoice ? present(0, 0) : presentSilently());
    },
    [present, presentSilently],
  );

  /** Recomeça do zero, com falas novas. */
  const restart = useCallback(() => {
    run.current++;
    voice.stop();
    scripts.current.clear();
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
  const onStage = current !== "done" && active !== null;

  // Com tudo na tela, completa o que ainda não foi narrado (resumos e mensagem final).
  useEffect(() => {
    if (current !== "done") return;
    let alive = true;
    void (async () => {
      for (const step of steps.filter((s) => sectionOf(s) === "noticias" || s === "motivacao")) {
        const script = await scriptFor(step);
        if (!alive) return;
        keep(step, script);
      }
    })();
    return () => {
      alive = false;
    };
  }, [current, keep, scriptFor, steps]);

  return {
    phase: current,
    visible: current === "done" ? steps : visible,
    active,
    waiting,
    caption,
    summaries,
    closing,
    quote,
    /** O destaque projetado da parte em cena. */
    highlight: onStage && highlight?.step === active ? highlight.text : null,
    /** O que já foi dito da parte em cena; null mostra tudo. */
    heard: onStage && heard?.step === active ? heard : null,
    start,
    restart,
    pause,
    resume,
    skip,
    finish,
  };
}

export type Show = ReturnType<typeof useShow>;

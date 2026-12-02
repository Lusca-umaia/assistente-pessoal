"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Voice } from "@/features/voice/use-voice";
import { useStored } from "@/lib/hooks";
import { LiveSession, type LiveEvents, type LiveStatus } from "./live-session";

/** Vozes do Gemini, com as de timbre masculino primeiro. */
export const LIVE_VOICES: { id: string; label: string }[] = [
  { id: "Charon", label: "Charon, informativo" },
  { id: "Schedar", label: "Schedar, equilibrado" },
  { id: "Iapetus", label: "Iapetus, claro" },
  { id: "Alnilam", label: "Alnilam, firme" },
  { id: "Orus", label: "Orus, firme" },
  { id: "Algenib", label: "Algenib, rouco" },
  { id: "Rasalgethi", label: "Rasalgethi, informativo" },
  { id: "Sadaltager", label: "Sadaltager, culto" },
  { id: "Fenrir", label: "Fenrir, animado" },
  { id: "Puck", label: "Puck, alegre" },
  { id: "Enceladus", label: "Enceladus, sussurrado" },
  { id: "Umbriel", label: "Umbriel, tranquilo" },
  { id: "Achird", label: "Achird, amigável" },
  { id: "Kore", label: "Kore, firme (feminina)" },
  { id: "Aoede", label: "Aoede, leve (feminina)" },
  { id: "Sulafat", label: "Sulafat, calorosa (feminina)" },
];

export const LIVE_VOICE_KEY = "jarvis:voz-ao-vivo";
/** A pessoa deixou a conversa ao vivo ligada: abre de novo ao iniciar o dia. */
const LIVE_ON_KEY = "jarvis:ao-vivo";
const DEFAULT_LIVE_VOICE = "Charon";

type Handlers = Pick<LiveEvents, "onUserSpeech" | "onHeard" | "onAnswerEnd"> & {
  /** Função chamada pelo Gemini. `seesPrivate`: o que é particular pode ir para ele. */
  onTool: (name: string, args: Record<string, unknown>, seesPrivate: boolean) => Promise<string>;
  /** A conversa caiu sozinha (cota, rede, microfone). */
  onDropped: () => void;
};

/**
 * A conversa ao vivo com o Gemini. Só abre quando a pessoa liga, porque o microfone
 * passa a ir para o Google enquanto ela estiver aberta.
 */
export function useLive(voice: Voice, handlers: Handlers) {
  const [voiceName, setVoiceName] = useStored(LIVE_VOICE_KEY, DEFAULT_LIVE_VOICE);
  const [wanted, setWanted] = useStored(LIVE_ON_KEY, "0");
  const [status, setStatus] = useState<LiveStatus | "off">("off");
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [caption, setCaption] = useState<string | null>(null);
  const session = useRef<LiveSession | null>(null);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  const { output } = voice;

  const start = useCallback(() => {
    session.current?.close();
    setError(null);
    const live: LiveSession = new LiveSession(output(), {
      onStatus: (next, problem) => {
        if (session.current !== live) return;
        setStatus(next === "closed" ? "off" : next);
        if (next === "closed") {
          session.current = null;
          setSpeaking(false);
          setCaption(null);
          if (problem) setError(problem);
          latest.current.onDropped();
        }
      },
      onSpeaking: (on) => session.current === live && setSpeaking(on),
      onCaption: (text) => session.current === live && setCaption(text),
      onUserSpeech: () => latest.current.onUserSpeech(),
      onHeard: (text) => latest.current.onHeard(text),
      onAnswerEnd: () => latest.current.onAnswerEnd(),
      onTool: (name, args) => latest.current.onTool(name, args, live.seesPrivate),
    });
    session.current = live;
    setWanted("1");
    void live.connect(LIVE_VOICES.some((v) => v.id === voiceName) ? voiceName : DEFAULT_LIVE_VOICE);
  }, [output, setWanted, voiceName]);

  /** Desligada pela pessoa: não abre sozinha da próxima vez. */
  const stop = useCallback(() => {
    setWanted("0");
    const live = session.current;
    session.current = null;
    live?.close();
    setStatus("off");
    setSpeaking(false);
    setCaption(null);
  }, [setWanted]);

  useEffect(() => () => session.current?.close(), []);

  const read = useCallback(async (lines: string[], onLine?: (text: string, index: number) => void) => (await session.current?.read(lines, onLine)) ?? false, []);
  const ask = useCallback((text: string) => void session.current?.ask(text), []);
  const silence = useCallback(() => session.current?.silence(), []);

  return { on: status !== "off", wanted: wanted === "1", status, error, speaking, caption, voiceName, setVoiceName, start, stop, read, ask, silence };
}

export type Live = ReturnType<typeof useLive>;

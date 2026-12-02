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
/** Preferência: a voz do Google em primeiro lugar. Ligada se nunca foi mudada. */
export const GOOGLE_FIRST_KEY = "jarvis:voz-google";
const DEFAULT_LIVE_VOICE = "Charon";

type Handlers = Pick<LiveEvents, "onUserSpeech" | "onHeard" | "onAnswerEnd"> & {
  /** Função chamada pelo Gemini. `seesPrivate`: o que é particular pode ir para ele. */
  onTool: (name: string, args: Record<string, unknown>, seesPrivate: boolean) => Promise<string>;
  /** A conversa caiu sozinha (cota, rede, microfone). */
  onDropped: () => void;
};

/**
 * A conversa ao vivo com o Gemini, que é a voz do Google. Com a preferência ligada, ela abre
 * sozinha quando o Jarvis vai falar ou ouvir; o microfone vai para o Google enquanto estiver
 * aberta. `available`: há chave do Gemini.
 */
export function useLive(voice: Voice, handlers: Handlers, available: boolean) {
  const [voiceName, setVoiceName] = useStored(LIVE_VOICE_KEY, DEFAULT_LIVE_VOICE);
  const [googleFirst] = useStored(GOOGLE_FIRST_KEY, "1");
  /** A pessoa encerrou a conversa nesta página: não abre sozinha até ela pedir. */
  const [ended, setEnded] = useState(false);
  /** Não abriu ou caiu (cota, rede, microfone): fica a voz deste computador nesta página. */
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState<LiveStatus | "off">("off");
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [caption, setCaption] = useState<string | null>(null);
  const session = useRef<LiveSession | null>(null);
  /** Encerrada ou com falha: o mesmo que `ended || failed`, lido na hora. */
  const blocked = useRef(false);
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  const { output } = voice;

  /**
   * Abre a conversa. Só um pedido da pessoa (`asked`) reabre depois de encerrada ou de uma falha.
   * True se ela está aberta ou abrindo.
   */
  const start = useCallback((asked = false) => {
    if (session.current) return true;
    if (blocked.current && !asked) return false;
    blocked.current = false;
    setError(null);
    setEnded(false);
    setFailed(false);
    const live: LiveSession = new LiveSession(output(), {
      onStatus: (next, problem) => {
        if (session.current !== live) return;
        setStatus(next === "closed" ? "off" : next);
        if (next === "closed") {
          session.current = null;
          setSpeaking(false);
          setCaption(null);
          if (problem) {
            setError(problem);
            setFailed(true);
            blocked.current = true;
          }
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
    void live.connect(LIVE_VOICES.some((v) => v.id === voiceName) ? voiceName : DEFAULT_LIVE_VOICE);
    return true;
  }, [output, voiceName]);

  /** Encerrada pela pessoa: nesta página, só abre de novo se ela pedir. */
  const stop = useCallback(() => {
    setEnded(true);
    blocked.current = true;
    const live = session.current;
    session.current = null;
    live?.close();
    setStatus("off");
    setSpeaking(false);
    setCaption(null);
  }, []);

  useEffect(() => () => session.current?.close(), []);

  const read = useCallback(async (lines: string[], onLine?: (text: string, index: number) => void) => (await session.current?.read(lines, onLine)) ?? false, []);
  /** Pergunta escrita. False se a conversa não chegou a abrir. */
  const ask = useCallback(async (text: string) => (await session.current?.ask(text)) ?? false, []);
  const silence = useCallback(() => session.current?.silence(), []);

  /** A voz do Google deve ser usada agora: preferida, com chave e sem falha nesta página. */
  const wanted = googleFirst === "1" && available && !ended && !failed;
  return { on: status !== "off", wanted, status, error, speaking, caption, voiceName, setVoiceName, start, stop, read, ask, silence };
}

export type Live = ReturnType<typeof useLive>;

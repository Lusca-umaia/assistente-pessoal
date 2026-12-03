"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useStored } from "@/hooks";
import { canRecord, LocalRecognition, type Recognition } from "@/browser/local-recognition";

type RecognitionClass = new () => Recognition;

/** `local`: o reconhecimento deste computador, em vez do navegador. */
function recognitionClass(local: boolean): RecognitionClass | null {
  if (local) return canRecord() ? LocalRecognition : null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "O microfone está bloqueado. Libere o acesso no cadeado ao lado do endereço.",
  "service-not-allowed": "Este navegador não permite o reconhecimento de fala. Use o Chrome ou o Edge.",
  network: "O reconhecimento de fala precisa de internet e só funciona no Chrome e no Edge. Você pode digitar a pergunta.",
  "audio-capture": "Nenhum microfone disponível.",
  local: "O reconhecimento deste computador falhou. Tente de novo ou use o do navegador, em Ajustes.",
};

/** Começos que o reconhecimento separa: "adia a tarefa" vira "a dia a tarefa". */
const tidy = (text: string) => text.replace(/^a dia/i, "Adia");

/** "Jarvis, vai chover?" → "vai chover?". Null se não chamou pelo nome. */
function afterWakeWord(text: string) {
  const match = text.match(/\b(?:d?j[aá]rvi[sz]|jarves|javis|jarbas)\b[\s,.!?]*(.*)$/i) ?? text.match(/^(?:e[iu],?\s+)?j[aá] vii?s\b[\s,.!?]*(.*)$/i);
  return match ? tidy(match[1].trim()) : null;
}

const noopSubscribe = () => () => {};

/** Responder quando alguém disser "Jarvis". */
export const HANDS_FREE_KEY = "jarvis:maos-livres";

/** Quem reconhece a fala: "local" (este computador) ou "browser". */
export const LISTENER_KEY = "jarvis:escuta";

/** A escuta escolhida, se dá para usá-la aqui. `installed`: a deste computador está instalada. */
export function useListener(installed: boolean) {
  const [stored, setStored] = useStored(LISTENER_KEY, "local");
  const local = installed && stored === "local";
  const supported = useSyncExternalStore(
    noopSubscribe,
    () => recognitionClass(local) !== null,
    () => false,
  );
  return { local, supported, choose: setStored };
}

const RESTART_MS = 400;

interface Options {
  /** O reconhecimento deste computador está instalado. */
  installed: boolean;
  /** Outro já usa o microfone (a conversa ao vivo): mãos livres em pausa. */
  suspended?: boolean;
  onQuestion: (text: string) => void;
  /** Começou a ouvir uma pergunta: quem fala se cala. */
  onListen: () => void;
  /** Desistiu sem perguntar nada. */
  onCancel: () => void;
}

/**
 * Escuta do microfone pelo reconhecimento de fala deste computador ou do navegador.
 * - `listen()`: ouve uma pergunta.
 * - mãos livres: espera alguém dizer "Jarvis".
 */
export function useListen({ installed, suspended = false, onQuestion, onListen, onCancel }: Options) {
  const { local, supported } = useListener(installed);
  const [storedHandsFree, setHandsFree] = useStored(HANDS_FREE_KEY, "0");
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);

  const current = useRef<Recognition | null>(null);
  const callbacks = useRef({ onQuestion, onListen, onCancel });
  useEffect(() => {
    callbacks.current = { onQuestion, onListen, onCancel };
  });

  const release = useCallback(() => {
    const recognition = current.current;
    current.current = null;
    if (!recognition) return;
    recognition.onend = recognition.onresult = recognition.onerror = null;
    recognition.abort();
  }, []);

  const fail = useCallback((code: string) => {
    if (code === "no-speech" || code === "aborted") return false;
    setError(ERRORS[code] ?? `O reconhecimento de fala falhou (${code}).`);
    return true;
  }, []);

  const listen = useCallback(() => {
    const Class = recognitionClass(local);
    if (!Class) return setError(ERRORS["service-not-allowed"]);
    release();
    setError(null);
    setTranscript("");
    setListening(true);
    callbacks.current.onListen();

    const recognition = new Class();
    recognition.lang = "pt-BR";
    recognition.continuous = false;
    recognition.interimResults = true;
    let heard = "";

    recognition.onresult = (event) => {
      heard = Array.from(event.results, (r) => r[0].transcript).join(" ").trim();
      setTranscript(heard);
    };
    recognition.onerror = (event) => void fail(event.error);
    recognition.onend = () => {
      current.current = null;
      setListening(false);
      setTranscript("");
      const question = afterWakeWord(heard) || tidy(heard);
      if (question) callbacks.current.onQuestion(question);
      else callbacks.current.onCancel();
    };

    current.current = recognition;
    try {
      recognition.start();
    } catch {
      release();
      setListening(false);
      setError("Não foi possível abrir o microfone. Tente de novo.");
      callbacks.current.onCancel();
    }
  }, [fail, local, release]);

  const cancel = useCallback(() => {
    release();
    setListening(false);
    setTranscript("");
    callbacks.current.onCancel();
  }, [release]);

  // Mãos livres: fica esperando o nome e reabre sempre que o navegador encerra a escuta.
  const handsFree = storedHandsFree === "1" && supported;
  useEffect(() => {
    if (!handsFree || listening || suspended) return;
    const Class = recognitionClass(local);
    if (!Class) return;
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    let mine: Recognition | null = null;

    const open = () => {
      if (!alive || current.current) return;
      const recognition = new Class();
      recognition.lang = "pt-BR";
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.onresult = (event) => {
        const result = event.results[event.results.length - 1];
        const question = result.isFinal ? afterWakeWord(result[0].transcript) : null;
        if (question === null) return;
        release();
        if (question) {
          callbacks.current.onListen();
          callbacks.current.onQuestion(question);
          timer = setTimeout(open, RESTART_MS);
        } else listen(); // chamou só pelo nome: ouve a pergunta
      };
      recognition.onerror = (event) => {
        if (fail(event.error)) setHandsFree("0");
      };
      recognition.onend = () => {
        current.current = null;
        if (alive) timer = setTimeout(open, RESTART_MS);
      };
      current.current = mine = recognition;
      try {
        recognition.start();
      } catch {
        current.current = null;
      }
    };

    open();
    return () => {
      alive = false;
      clearTimeout(timer);
      // Quem começou a ouvir uma pergunta já trocou a escuta.
      if (mine && current.current === mine) release();
    };
  }, [fail, handsFree, listen, listening, local, release, setHandsFree, suspended]);

  useEffect(() => release, [release]);

  return {
    listening,
    transcript,
    error,
    handsFree,
    listen,
    cancel,
  };
}

export type Listener = ReturnType<typeof useListen>;

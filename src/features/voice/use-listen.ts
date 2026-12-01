"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useStored } from "@/lib/hooks";

// O TypeScript não traz os tipos do reconhecimento de fala; só o que usamos.
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}
interface RecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: Event & { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "O microfone está bloqueado. Libere o acesso no cadeado ao lado do endereço.",
  "service-not-allowed": "Este navegador não permite o reconhecimento de fala. Use o Chrome ou o Edge.",
  network: "O reconhecimento de fala precisa de internet e só funciona no Chrome e no Edge. Você pode digitar a pergunta.",
  "audio-capture": "Nenhum microfone encontrado.",
};

/** "Jarvis, vai chover?" → "vai chover?". Null se não chamou pelo nome. */
function afterWakeWord(text: string) {
  const match = text.match(/\b(?:j[aá]rvis|jarves|djarvis|jarbas)\b[\s,.!?]*(.*)$/i);
  return match ? match[1].trim() : null;
}

const noopSubscribe = () => () => {};

/** Responder quando alguém disser "Jarvis". */
export const HANDS_FREE_KEY = "jarvis:maos-livres";

/** O navegador reconhece fala? */
export const useListenSupport = () =>
  useSyncExternalStore(
    noopSubscribe,
    () => recognitionClass() !== null,
    () => false,
  );

const RESTART_MS = 400;

interface Options {
  onQuestion: (text: string) => void;
  /** Começou a ouvir uma pergunta: quem fala se cala. */
  onListen: () => void;
  /** Desistiu sem perguntar nada. */
  onCancel: () => void;
}

/**
 * Escuta do microfone pelo reconhecimento de fala do navegador.
 * - `listen()`: ouve uma pergunta.
 * - mãos livres: espera alguém dizer "Jarvis".
 */
export function useListen({ onQuestion, onListen, onCancel }: Options) {
  const supported = useListenSupport();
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
    const Class = recognitionClass();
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
      const question = afterWakeWord(heard) || heard;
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
  }, [fail, release]);

  const cancel = useCallback(() => {
    release();
    setListening(false);
    setTranscript("");
    callbacks.current.onCancel();
  }, [release]);

  // Mãos livres: fica esperando o nome e reabre sempre que o navegador encerra a escuta.
  const handsFree = storedHandsFree === "1" && supported;
  useEffect(() => {
    if (!handsFree || listening) return;
    const Class = recognitionClass();
    if (!Class) return;
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;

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
      current.current = recognition;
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
    };
  }, [fail, handsFree, listen, listening, release, setHandsFree]);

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

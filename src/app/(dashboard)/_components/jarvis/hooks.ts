"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createJarvisFx, playChirp } from "./voice-fx";

// --- Relógio -----------------------------------------------------------------

let now: Date | null = null;
const clockListeners = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | null = null;

function subscribeClock(onChange: () => void) {
  clockListeners.add(onChange);
  if (!clockTimer) {
    now = new Date();
    clockTimer = setInterval(() => {
      now = new Date();
      clockListeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    clockListeners.delete(onChange);
    if (clockListeners.size === 0 && clockTimer) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
  };
}

/** Hora atual, atualizada a cada segundo (null no servidor, para não divergir na hidratação). */
export function useNow() {
  return useSyncExternalStore(
    subscribeClock,
    () => now,
    () => null,
  );
}

// --- Preferências no navegador ------------------------------------------------

const STORAGE_EVENT = "jarvis-storage";

function subscribeStorage(onChange: () => void) {
  window.addEventListener(STORAGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(STORAGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function readStored(key: string, storage: "local" | "session" = "local") {
  try {
    return (storage === "local" ? localStorage : sessionStorage).getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string, storage: "local" | "session" = "local") {
  try {
    (storage === "local" ? localStorage : sessionStorage).setItem(key, value);
  } catch {}
  window.dispatchEvent(new Event(STORAGE_EVENT));
}

/** Valor guardado no localStorage, sincronizado entre componentes e abas. */
export function useStored(key: string, fallback: string) {
  const value = useSyncExternalStore(
    subscribeStorage,
    () => readStored(key) ?? fallback,
    () => fallback,
  );
  const set = useCallback((next: string) => writeStored(key, next), [key]);
  return [value, set] as const;
}

// --- Voz ---------------------------------------------------------------------

export type VoiceEngine = "piper" | "browser";

/**
 * Vozes do navegador preferidas, em ordem. As "Online (Natural)" são as vozes
 * neurais do Microsoft Edge; depois vêm as do Windows e do Chrome.
 */
const PREFERRED = [
  /antonio.*natural/i,
  /(donato|fabio|humberto|julio|nicolau|valerio).*natural/i,
  /natural/i,
  /antonio/i,
  /daniel/i,
  /google português/i,
  /thalita|francisca|maria/i,
];

function subscribeVoices(onChange: () => void) {
  if (!("speechSynthesis" in window)) return () => {};
  speechSynthesis.addEventListener("voiceschanged", onChange);
  return () => speechSynthesis.removeEventListener("voiceschanged", onChange);
}

let voicesCache: SpeechSynthesisVoice[] = [];
function getPortugueseVoices() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return voicesCache;
  const list = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("pt"));
  // Mantém a mesma referência enquanto a lista não muda (exigência do useSyncExternalStore).
  if (list.length !== voicesCache.length || list.some((v, i) => v.voiceURI !== voicesCache[i]?.voiceURI)) {
    voicesCache = list;
  }
  return voicesCache;
}

const EMPTY: SpeechSynthesisVoice[] = [];
const noopSubscribe = () => () => {};

/**
 * Leitura em voz alta, frase por frase, informando a frase atual.
 * - "piper": voz local do Jarvis (servidor), com efeito de IA via Web Audio.
 * - "browser": Web Speech API (no Edge, vozes neurais "Natural").
 * Se a voz local falhar, continua com a do navegador.
 */
export function useSpeech({ piperAvailable }: { piperAvailable: boolean }) {
  const voices = useSyncExternalStore(subscribeVoices, getPortugueseVoices, () => EMPTY);
  const [voiceURI, setVoiceURI] = useStored("jarvis:voz", "");
  const [muted, setMuted] = useStored("jarvis:mudo", "0");
  const [storedEngine, setEngine] = useStored("jarvis:motor", "piper");
  const [fx, setFx] = useStored("jarvis:efeito", "1");
  const [current, setCurrent] = useState(-1);
  const [speaking, setSpeaking] = useState(false);
  const session = useRef(0);
  const audio = useRef<{ ctx: AudioContext; fxInput: AudioNode; source: AudioBufferSourceNode | null } | null>(null);

  // No servidor é sempre false; no navegador, confere depois da hidratação (sem divergência no HTML).
  const browserSupported = useSyncExternalStore(
    noopSubscribe,
    () => "speechSynthesis" in window,
    () => false,
  );

  const engine: VoiceEngine = storedEngine === "piper" && piperAvailable ? "piper" : "browser";
  const supported = engine === "piper" || browserSupported;

  const voice =
    voices.find((v) => v.voiceURI === voiceURI) ??
    PREFERRED.map((re) => voices.find((v) => v.lang === "pt-BR" && re.test(v.name))).find(Boolean) ??
    voices.find((v) => v.lang === "pt-BR") ??
    voices[0] ??
    null;
  const hasNaturalVoices = voices.some((v) => /natural/i.test(v.name));

  /** AudioContext criado no clique (o navegador exige um gesto para tocar som). */
  const getAudio = useCallback(async () => {
    if (!audio.current) {
      const ctx = new AudioContext();
      const chain = createJarvisFx(ctx);
      chain.output.connect(ctx.destination);
      audio.current = { ctx, fxInput: chain.input, source: null };
    }
    if (audio.current.ctx.state === "suspended") await audio.current.ctx.resume();
    return audio.current;
  }, []);

  const finish = useCallback((id: number) => {
    if (session.current !== id) return;
    setSpeaking(false);
    setCurrent(-1);
  }, []);

  const stop = useCallback(() => {
    session.current++;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    try {
      audio.current?.source?.stop();
    } catch {}
    setSpeaking(false);
    setCurrent(-1);
  }, []);

  /** Voz do navegador, a partir da frase `from`. */
  const speakBrowser = useCallback(
    (lines: string[], id: number, from = 0) => {
      if (!("speechSynthesis" in window)) return finish(id);
      speechSynthesis.cancel();
      const natural = voice && /natural/i.test(voice.name);

      lines.slice(from).forEach((line, k) => {
        const i = from + k;
        const u = new SpeechSynthesisUtterance(line);
        u.lang = "pt-BR";
        if (voice) u.voice = voice;
        // Vozes neurais já têm boa entonação; nas outras, um tom um pouco mais grave.
        u.rate = natural ? 1.05 : 1.04;
        u.pitch = natural ? 0.95 : 0.9;
        u.onstart = () => session.current === id && setCurrent(i);
        u.onend = u.onerror = () => i === lines.length - 1 && finish(id);
        speechSynthesis.speak(u);
      });
    },
    [finish, voice],
  );

  /** Voz local: busca a próxima frase enquanto toca a atual. */
  const speakPiper = useCallback(
    async (lines: string[], id: number) => {
      const a = await getAudio();
      const target = fx === "1" ? a.fxInput : a.ctx.destination;

      const load = (i: number) =>
        fetch("/api/tts", { method: "POST", body: JSON.stringify({ text: lines[i] }) }).then(async (r) => {
          if (!r.ok) throw new Error(await r.text());
          return a.ctx.decodeAudioData(await r.arrayBuffer());
        });

      let next = load(0);
      next.catch(() => {}); // o erro é tratado no laço abaixo
      await playChirp(a.ctx, a.ctx.destination);

      for (let i = 0; i < lines.length; i++) {
        let buffer: AudioBuffer;
        try {
          buffer = await next;
        } catch (error) {
          console.warn("[voz local] usando a voz do navegador:", error);
          if (session.current === id) speakBrowser(lines, id, i);
          return;
        }
        if (session.current !== id) return;
        if (i + 1 < lines.length) next = load(i + 1);
        next.catch(() => {}); // o erro é tratado na próxima volta

        setCurrent(i);
        await new Promise<void>((resolve) => {
          const source = a.ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(target);
          source.onended = () => resolve();
          a.source = source;
          source.start();
        });
        if (session.current !== id) return;
      }
      finish(id);
    },
    [finish, fx, getAudio, speakBrowser],
  );

  const speak = useCallback(
    (lines: string[]) => {
      if (lines.length === 0) return;
      stop();
      const id = ++session.current;
      setSpeaking(true);
      setCurrent(0);
      if (engine === "piper") void speakPiper(lines, id);
      else speakBrowser(lines, id);
    },
    [engine, speakBrowser, speakPiper, stop],
  );

  // Para de falar ao sair da página.
  useEffect(
    () => () => {
      session.current++;
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      void audio.current?.ctx.close();
      audio.current = null;
    },
    [],
  );

  return {
    supported,
    engine,
    setEngine: (value: VoiceEngine) => setEngine(value),
    piperAvailable,
    fx: fx === "1",
    setFx: (value: boolean) => setFx(value ? "1" : "0"),
    voices,
    voice,
    hasNaturalVoices,
    setVoiceURI,
    muted: muted === "1",
    setMuted: (value: boolean) => setMuted(value ? "1" : "0"),
    speaking,
    current,
    speak,
    stop,
  };
}
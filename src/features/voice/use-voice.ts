"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { speakable } from "@/lib/speech-text";
import { DEFAULT_FX, FX_KEY, JarvisAudio, type SoundName } from "./audio";
import { useStored } from "@/lib/hooks";

export type VoiceEngine = "piper" | "browser";

/** Velocidade da fala; só o Kokoro obedece. */
export const SPEED_KEY = "jarvis:ritmo";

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

const EMPTY: SpeechSynthesisVoice[] = [];
let voicesCache = EMPTY;

function getPortugueseVoices() {
  if (!("speechSynthesis" in window)) return EMPTY;
  const list = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("pt"));
  // Mantém a mesma referência enquanto a lista não muda (exigência do useSyncExternalStore).
  if (list.length !== voicesCache.length || list.some((v, i) => v.voiceURI !== voicesCache[i]?.voiceURI)) {
    voicesCache = list;
  }
  return voicesCache;
}

const noopSubscribe = () => () => {};

async function* iterate(lines: Iterable<string> | AsyncIterable<string>) {
  yield* lines;
}

/**
 * Fala do Jarvis, frase por frase.
 * - "piper": voz deste computador (servidor), com tratamento via Web Audio.
 * - "browser": Web Speech API (no Edge, vozes neurais "Natural").
 * Se a voz local falhar, continua com a do navegador.
 */
export function useVoice({ piperAvailable, model }: { piperAvailable: boolean; model: string | null }) {
  const voices = useSyncExternalStore(subscribeVoices, getPortugueseVoices, () => EMPTY);
  const [voiceURI, setVoiceURI] = useStored("jarvis:voz", "");
  const [storedEngine, setEngine] = useStored("jarvis:motor", "piper");
  const [fx, setFx] = useStored(FX_KEY, DEFAULT_FX);
  const [speed, setSpeed] = useStored(SPEED_KEY, "1");
  const [speaking, setSpeaking] = useState(false);

  const session = useRef(0);
  const audio = useRef<JarvisAudio | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const prepared = useRef(new Map<string, Promise<AudioBuffer>>());
  /** Frases pedidas que ainda não chegaram: ao parar, ninguém mais espera por elas. */
  const waiting = useRef(new AbortController());
  const fakeLevel = useRef(0); // a voz do navegador não passa pela Web Audio: o nível é simulado

  // No servidor é sempre false; no navegador, confere depois da hidratação.
  const browserSupported = useSyncExternalStore(
    noopSubscribe,
    () => "speechSynthesis" in window,
    () => false,
  );

  const engine: VoiceEngine = storedEngine === "piper" && piperAvailable ? "piper" : "browser";

  const voice = useMemo(
    () =>
      voices.find((v) => v.voiceURI === voiceURI) ??
      PREFERRED.map((re) => voices.find((v) => v.lang === "pt-BR" && re.test(v.name))).find(Boolean) ??
      voices.find((v) => v.lang === "pt-BR") ??
      voices[0] ??
      null,
    [voices, voiceURI],
  );

  /** Liga o áudio. Precisa ser chamado num clique ou tecla (exigência do navegador). */
  const unlock = useCallback(() => {
    audio.current ??= new JarvisAudio();
    if (audio.current.ctx.state === "suspended") void audio.current.ctx.resume();
    return audio.current;
  }, []);

  /** Onde tocar uma voz que vem de fora (a conversa ao vivo), com o mesmo tratamento. */
  const output = useCallback(() => {
    const a = unlock();
    return { ctx: a.ctx, node: a.voice(fx) };
  }, [fx, unlock]);

  const sound = useCallback((name: SoundName, index?: number) => {
    if (audio.current?.ctx.state === "running") audio.current.play(name, index);
  }, []);

  /** Volume atual da voz, de 0 a 1 (para o reator e a onda). */
  const level = useCallback(() => {
    if (fakeLevel.current > 0) return 0.35 + 0.3 * Math.abs(Math.sin(performance.now() / 130));
    return audio.current?.level() ?? 0;
  }, []);

  /** Áudio de uma frase na voz local; guarda para não sintetizar duas vezes. */
  const load = useCallback(
    (text: string) => {
      const key = `${model}|${speed}|${text}`; // trocou de voz ou de ritmo: sintetiza de novo
      const cached = prepared.current.get(key);
      if (cached) return cached;

      const ctx = unlock().ctx;
      const job = fetch("/api/tts", { method: "POST", body: JSON.stringify({ text: speakable(text), speed: Number(speed) }), signal: waiting.current.signal }).then(async (r) => {
        if (!r.ok) throw new Error(await r.text());
        return ctx.decodeAudioData(await r.arrayBuffer());
      });
      job.catch(() => prepared.current.delete(key));
      if (prepared.current.size > 60) prepared.current.delete(prepared.current.keys().next().value!);
      prepared.current.set(key, job);
      return job;
    },
    [model, speed, unlock],
  );

  /** Adianta a síntese das próximas frases, para a fala começar sem espera. */
  const warm = useCallback(
    (lines: string[]) => {
      if (engine !== "piper" || !audio.current) return;
      for (const line of lines) void load(line).catch(() => {});
    },
    [engine, load],
  );

  const playBuffer = useCallback(
    (buffer: AudioBuffer) =>
      new Promise<void>((resolve) => {
        const a = unlock();
        const node = new AudioBufferSourceNode(a.ctx, { buffer });
        node.connect(a.voice(fx));
        node.onended = () => resolve();
        source.current = node;
        node.start();
      }),
    [fx, unlock],
  );

  const speakInBrowser = useCallback(
    (text: string) =>
      new Promise<void>((resolve) => {
        if (!("speechSynthesis" in window)) return resolve();
        const natural = voice !== null && /natural/i.test(voice.name);
        const u = new SpeechSynthesisUtterance(speakable(text));
        u.lang = "pt-BR";
        if (voice) u.voice = voice;
        // Vozes neurais já têm boa entonação; nas outras, um tom um pouco mais grave.
        u.rate = 1.04;
        u.pitch = natural ? 0.95 : 0.9;
        u.onstart = () => void (fakeLevel.current = 1);
        u.onend = u.onerror = () => {
          fakeLevel.current = 0;
          resolve();
        };
        speechSynthesis.speak(u);
      }),
    [voice],
  );

  const silence = useCallback(() => {
    session.current++;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    try {
      source.current?.stop();
    } catch {}
    source.current = null;
    fakeLevel.current = 0;
    setSpeaking(false);
  }, []);

  const stop = useCallback(() => {
    silence();
    waiting.current.abort();
    waiting.current = new AbortController();
  }, [silence]);

  /**
   * Fala as frases em ordem (aceita frases que ainda estão sendo escritas).
   * Devolve true se chegou ao fim, ou false se foi interrompida.
   */
  const say = useCallback(
    async (lines: Iterable<string> | AsyncIterable<string>, onLine?: (text: string, index: number) => void) => {
      silence();
      const id = ++session.current;
      const active = () => session.current === id;
      const iterator = iterate(lines);
      let local = engine === "piper";

      // Pega a próxima frase e já começa a sintetizar, enquanto a atual toca.
      const fetchNext = async () => {
        const { value, done } = await iterator.next();
        if (done) return null;
        const buffer = local ? load(value) : null;
        buffer?.catch(() => {}); // o erro é tratado na hora de tocar
        return { text: value, buffer };
      };

      let next = fetchNext();
      for (let i = 0; ; i++) {
        const item = await next;
        if (!active()) return false;
        if (!item) break;
        next = fetchNext();

        const buffer = await item.buffer?.catch((error) => {
          if (!active()) return null;
          console.warn("[voz local] usando a voz do navegador:", error);
          local = false;
          return null;
        });
        if (!active()) return false;

        setSpeaking(true);
        onLine?.(item.text, i);
        if (buffer) await playBuffer(buffer);
        else await speakInBrowser(item.text);
        if (!active()) return false;
      }

      setSpeaking(false);
      return true;
    },
    [engine, load, playBuffer, silence, speakInBrowser],
  );

  // Para de falar ao sair da página.
  useEffect(() => {
    const cache = prepared.current;
    const counter = session;
    return () => {
      counter.current++;
      cache.clear();
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      void audio.current?.ctx.close();
      audio.current = null;
    };
  }, []);

  return {
    supported: engine === "piper" || browserSupported,
    engine,
    setEngine,
    piperAvailable,
    fx,
    setFx,
    speed,
    setSpeed,
    voices,
    voice,
    hasNaturalVoices: voices.some((v) => /natural/i.test(v.name)),
    setVoiceURI,
    speaking,
    unlock,
    output,
    sound,
    level,
    warm,
    say,
    stop,
  };
}

export type Voice = ReturnType<typeof useVoice>;

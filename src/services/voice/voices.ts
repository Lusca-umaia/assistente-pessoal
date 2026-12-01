import { env } from "@/lib/env";
import { ADVANCED_VOICE, needsGpu, VOICES } from "./catalog";
import { isChatterboxInstalled, speakWithChatterbox, type SpeakOptions } from "./chatterbox";
import { isPiperVoiceInstalled, synthesizeWithPiper } from "./piper";

/** As vozes deste computador: as do Piper e a avançada. */

export const isVoiceInstalled = (id: string) => (needsGpu(id) ? isChatterboxInstalled() : isPiperVoiceInstalled(id));

/** Vozes do Piper prontas para uso: as do catálogo e a do .env, se for outra. */
const piperVoices = () => [...new Set([env.voice.model, ...VOICES.map((v) => v.id)])].filter(isPiperVoiceInstalled);

export const installedVoices = () => [...piperVoices(), ...(isChatterboxInstalled() ? [ADVANCED_VOICE] : [])];

/** Voz em uso: a escolhida na tela, a do .env ou a primeira do Piper. Null se não há nenhuma. */
export function resolveVoice(chosen: string | null): string | null {
  if (chosen && installedVoices().includes(chosen)) return chosen;
  return piperVoices()[0] ?? null;
}

/** A voz em uso ocupa a placa de vídeo: o modelo de IA deste computador fica de fora. */
export const usesGpuVoice = (chosen: string | null) => {
  const voice = resolveVoice(chosen);
  return voice !== null && needsGpu(voice);
};

/** Uma frase em .wav. Se a voz avançada falhar, a do Piper assume. */
export async function synthesize(voice: string, text: string, options: SpeakOptions = {}): Promise<Buffer> {
  if (!needsGpu(voice)) return synthesizeWithPiper(voice, text);
  try {
    return await speakWithChatterbox(text, options);
  } catch (error) {
    if (options.signal?.aborted) throw error;
    const reserve = piperVoices()[0];
    if (!reserve) throw error;
    console.warn(`[voz] ${error instanceof Error ? error.message : error} Usando ${reserve}.`);
    return synthesizeWithPiper(reserve, text);
  }
}

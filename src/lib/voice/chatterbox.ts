import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { piperDir } from "./piper";
import { workerFor } from "./worker";

/** Voz avançada: Chatterbox Multilingual na placa de vídeo (scripts/chatterbox-worker.mjs). */

const MAX_CHARS = 600;
/** Só uma amostra: não vale segurar a placa. */
const SAMPLE_IDLE_MS = 60_000;

export const chatterboxDir = () => join(piperDir(), "chatterbox");

/** Gravado por último na instalação: sem ele, ela ficou pela metade. */
export const READY_FILE = "pronto.json";

/** O DirectML, que a voz usa, só existe no Windows. */
export const chatterboxSupported = () => process.platform === "win32" && process.arch === "x64";

export const isChatterboxInstalled = () => chatterboxSupported() && existsSync(join(chatterboxDir(), READY_FILE));

export interface SpeakOptions {
  signal?: AbortSignal;
  /** É só para ouvir como ela é. */
  sample?: boolean;
  /** 1 é o normal. Só o Kokoro obedece. */
  speed?: number;
}

const worker = () => workerFor({ name: "A voz avançada", script: "chatterbox-worker.mjs", args: () => [chatterboxDir()] });

export async function speakWithChatterbox(text: string, { signal, sample }: SpeakOptions = {}): Promise<Buffer> {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
  const { wav } = await worker().request({ text: clean }, { signal, idleMs: sample ? SAMPLE_IDLE_MS : undefined });
  return Buffer.from(String(wav), "base64");
}

/** Deixa o modelo carregado antes da primeira fala. */
export const warmChatterbox = () => worker().load();

/** Libera a placa de vídeo. */
export const stopChatterbox = () => worker().stop();

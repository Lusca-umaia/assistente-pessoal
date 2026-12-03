import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { KOKORO } from "./catalog";
import { READY_FILE, type SpeakOptions } from "./chatterbox";
import { piperDir, piperExe } from "./piper";
import { workerFor } from "./worker";

/** Kokoro no processador (scripts/kokoro-worker.mjs). Usa o espeak-ng que vem com o Piper. */

const MAX_CHARS = 1200;

export const kokoroDir = () => join(piperDir(), "kokoro");

/** Só testado no Windows. */
export const kokoroSupported = () => process.platform === "win32" && process.arch === "x64";

export const isKokoroInstalled = () => kokoroSupported() && existsSync(piperExe()) && existsSync(join(kokoroDir(), READY_FILE));

const worker = () => workerFor({ name: "A voz Kokoro", script: "kokoro-worker.mjs", args: () => [kokoroDir(), join(piperDir(), "piper")] });

export async function speakWithKokoro(id: string, text: string, { signal, speed = 1 }: SpeakOptions = {}): Promise<Buffer> {
  const voice = KOKORO.find((v) => v.id === id);
  if (!voice) throw new Error(`Voz desconhecida: ${id}`);
  const clean = text.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
  const { wav } = await worker().request({ text: clean, mix: voice.mix, speed }, { signal });
  return Buffer.from(String(wav), "base64");
}

/** Deixa o modelo carregado antes da primeira fala. */
export const warmKokoro = () => worker().load();

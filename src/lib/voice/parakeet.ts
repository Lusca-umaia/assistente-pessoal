import "server-only";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { READY_FILE } from "./chatterbox";
import { parseCommand } from "@/lib/jarvis/commands";
import { piperDir } from "./piper";
import { workerFor } from "./worker";

/** Reconhecimento de fala neste computador: Parakeet TDT 0.6B v3 (scripts/parakeet-worker.mjs). */

export const parakeetDir = () => join(piperDir(), "parakeet");

/** Só testado no Windows. */
export const parakeetSupported = () => process.platform === "win32" && process.arch === "x64";

export const isParakeetInstalled = () => parakeetSupported() && existsSync(join(parakeetDir(), READY_FILE));

const worker = () => workerFor({ name: "A escuta deste computador", script: "parakeet-worker.mjs", args: () => [parakeetDir()] });

/** Quanto o texto parece algo dito ao Jarvis. A data só preenche o comando, que é descartado. */
const fit = (text: string) => (/\bjarvis\b/i.test(text) ? 2 : 0) + (parseCommand(text, "2026-01-01") ? 1 : 0);

interface TranscribeOptions {
  signal?: AbortSignal;
  /** Prévia, enquanto a pessoa fala: só o jeito mais rápido. */
  partial?: boolean;
}

/** Áudio de um canal, 16 bits, em texto. Nada é gravado em disco. */
export async function transcribe(audio: Buffer, rate: number, { signal, partial = false }: TranscribeOptions = {}): Promise<string> {
  const { texts } = await worker().request({ audio: audio.toString("base64"), rate, context: !partial }, { signal });
  // O áudio curto vem ouvido de dois jeitos. No empate, vale o que teve contexto, se entendeu algo.
  const [alone, withContext] = texts as string[];
  return withContext && fit(withContext) >= fit(alone) ? withContext : alone;
}

/** Deixa o modelo carregado antes da primeira pergunta. */
export const warmParakeet = () => worker().load();

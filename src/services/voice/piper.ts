import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { env } from "@/lib/env";
import { VOICES } from "./catalog";

/**
 * Voz local do Jarvis com o Piper (TTS de código aberto, offline).
 * Mantém um processo aberto por voz, com o modelo carregado: cada linha enviada
 * vira um .wav, e o Piper responde com o caminho do arquivo no stdout.
 */

const TIMEOUT_MS = 30_000;
const MAX_CHARS = 1200;
/** Sem uso, o processo fecha e libera memória; volta sozinho na próxima frase. */
const IDLE_MS = 10 * 60_000;

export const piperDir = () => resolve(env.voice.dir);
export const piperExe = () => join(piperDir(), "piper", process.platform === "win32" ? "piper.exe" : "piper");
const modelPath = (voice: string) => join(piperDir(), "voices", `${voice}.onnx`);

export function isVoiceInstalled(voice: string) {
  const model = modelPath(voice);
  return existsSync(piperExe()) && existsSync(model) && existsSync(`${model}.json`);
}

/** Vozes prontas para uso: as do catálogo e a do .env, se for outra. */
export const installedVoices = () =>
  [...new Set([env.voice.model, ...VOICES.map((v) => v.id)])].filter(isVoiceInstalled);

/** Voz em uso: a escolhida na tela, a do .env ou a primeira instalada. Null se não há nenhuma. */
export function resolveVoice(chosen: string | null): string | null {
  const installed = installedVoices();
  if (chosen && installed.includes(chosen)) return chosen;
  return installed[0] ?? null;
}

interface Pending {
  resolve: (file: string) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class PiperProcess {
  private child: ChildProcessWithoutNullStreams | null = null;
  private pending: Pending[] = [];
  private outDir: string;
  private idle: ReturnType<typeof setTimeout> | null = null;
  /** Encadeia as requisições: uma frase por vez no processo. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly voice: string) {
    // Cada voz grava na sua pasta, para uma não ler o arquivo da outra.
    this.outDir = join(piperDir(), "tmp", voice);
  }

  private start() {
    const child = spawn(
      piperExe(),
      [
        "--model",
        modelPath(this.voice),
        "--output_dir",
        this.outDir,
        "--length_scale",
        String(env.voice.lengthScale),
        "--sentence_silence",
        "0.15",
      ],
      { cwd: join(piperDir(), "piper"), windowsHide: true },
    );

    createInterface({ input: child.stdout }).on("line", (line) => {
      const file = line.trim();
      if (!file) return;
      const next = this.pending.shift();
      if (next) {
        clearTimeout(next.timer);
        next.resolve(file);
      }
    });
    child.stderr.on("data", () => {}); // logs do Piper: ignorados
    child.stdin.on("error", () => {}); // processo encerrado no meio: tratado em "exit"
    const closed = () => {
      if (this.child === child) this.child = null;
      for (const p of this.pending.splice(0)) {
        clearTimeout(p.timer);
        p.reject(new Error("O Piper foi encerrado."));
      }
    };
    child.on("exit", closed);
    child.on("error", closed);

    this.child = child;
    return child;
  }

  private run(text: string) {
    // Sem a pasta, o Piper informa um arquivo que não existe (ela pode ter sido limpa).
    mkdirSync(this.outDir, { recursive: true });
    const child = this.child ?? this.start();
    return new Promise<string>((resolvePath, reject) => {
      const timer = setTimeout(() => {
        reject(new Error("O Piper demorou demais para responder."));
        child.kill(); // reinicia na próxima chamada
      }, TIMEOUT_MS);
      this.pending.push({ resolve: resolvePath, reject, timer });
      child.stdin.write(`${text}\n`);
    });
  }

  /** Sintetiza uma frase e devolve o .wav. */
  synthesize(text: string): Promise<Buffer> {
    const clean = text.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
    const job = this.queue.then(async () => {
      if (this.idle) clearTimeout(this.idle);
      try {
        const file = await this.run(clean);
        try {
          return await readFile(file);
        } finally {
          void rm(file, { force: true });
        }
      } finally {
        this.idle = setTimeout(() => this.stop(), IDLE_MS);
        this.idle.unref();
      }
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  stop() {
    if (this.idle) clearTimeout(this.idle);
    this.child?.kill();
  }
}

// Processos reaproveitados entre recarregamentos do `next dev`
// (ao mudar a classe, aumente a versão para encerrar os antigos).
const VERSION = 3;
interface Shared {
  version: number;
  processes: Map<string, PiperProcess>;
}
const globalForPiper = globalThis as unknown as { piper?: { stop(): void }; piperShared?: Shared };

function shared() {
  const current = globalForPiper.piperShared;
  if (current?.version === VERSION) return current;
  globalForPiper.piper?.stop(); // formato anterior: um processo só
  delete globalForPiper.piper;
  current?.processes.forEach((p) => p.stop());

  const created: Shared = { version: VERSION, processes: new Map() };
  globalForPiper.piperShared = created;
  process.once("exit", () => created.processes.forEach((p) => p.stop()));
  return created;
}

/** Sintetiza uma frase com uma voz instalada. */
export function synthesize(voice: string, text: string) {
  const { processes } = shared();
  let piper = processes.get(voice);
  if (!piper) {
    piper = new PiperProcess(voice);
    processes.set(voice, piper);
  }
  return piper.synthesize(text);
}

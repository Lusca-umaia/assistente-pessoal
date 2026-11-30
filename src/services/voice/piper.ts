import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { env } from "@/lib/env";

/**
 * Voz local do Jarvis com o Piper (TTS de código aberto, offline).
 * Mantém um processo aberto com o modelo carregado: cada linha enviada vira
 * um .wav, e o Piper responde com o caminho do arquivo no stdout.
 */

const TIMEOUT_MS = 30_000;
const MAX_CHARS = 1200;

const paths = () => {
  const dir = resolve(env.voice.dir);
  return {
    exe: join(dir, "piper", process.platform === "win32" ? "piper.exe" : "piper"),
    model: join(dir, "voices", `${env.voice.model}.onnx`),
  };
};

export function isPiperInstalled() {
  const { exe, model } = paths();
  return existsSync(exe) && existsSync(model) && existsSync(`${model}.json`);
}

interface Pending {
  resolve: (file: string) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class PiperProcess {
  private child: ChildProcessWithoutNullStreams | null = null;
  private pending: Pending[] = [];
  private outDir = join(resolve(env.voice.dir), "tmp");
  /** Encadeia as requisições: uma frase por vez no processo. */
  private queue: Promise<unknown> = Promise.resolve();

  private start() {
    const { exe, model } = paths();

    const child = spawn(
      exe,
      ["--model", model, "--output_dir", this.outDir, "--length_scale", String(env.voice.lengthScale), "--sentence_silence", "0.15"],
      { cwd: join(resolve(env.voice.dir), "piper"), windowsHide: true },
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
    child.on("exit", () => {
      this.child = null;
      for (const p of this.pending.splice(0)) {
        clearTimeout(p.timer);
        p.reject(new Error("O Piper foi encerrado."));
      }
    });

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
      const file = await this.run(clean);
      try {
        return await readFile(file);
      } finally {
        void rm(file, { force: true });
      }
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  stop() {
    this.child?.kill();
  }
}

// Um único processo, reaproveitado entre recarregamentos do `next dev`
// (ao mudar a classe, aumente a versão para encerrar o processo antigo).
const VERSION = 2;
const globalForPiper = globalThis as unknown as { piper?: PiperProcess; piperVersion?: number };

function shared() {
  if (globalForPiper.piper && globalForPiper.piperVersion === VERSION) return globalForPiper.piper;
  globalForPiper.piper?.stop();

  const created = new PiperProcess();
  globalForPiper.piper = created;
  globalForPiper.piperVersion = VERSION;
  process.once("exit", () => created.stop());
  return created;
}

export const piper = shared();

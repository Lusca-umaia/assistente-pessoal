import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { piperDir } from "./piper";

/**
 * Voz avançada: Chatterbox Multilingual na placa de vídeo, num processo próprio
 * (scripts/chatterbox-worker.mjs) com o modelo carregado.
 */

const LOAD_MS = 60_000;
const SPEAK_MS = 45_000;
const MAX_CHARS = 600;
/** Sem uso, libera a placa de vídeo; carregar de novo leva uns dez segundos. */
const IDLE_MS = 30 * 60_000;
/** Só uma amostra: não vale segurar a placa. */
const SAMPLE_IDLE_MS = 60_000;

export const chatterboxDir = () => join(piperDir(), "chatterbox");

/** Gravado por último na instalação: sem ele, ela ficou pela metade. */
export const READY_FILE = "pronto.json";

/** O DirectML, que a voz usa, só existe no Windows. */
export const chatterboxSupported = () => process.platform === "win32" && process.arch === "x64";

export const isChatterboxInstalled = () => chatterboxSupported() && existsSync(join(chatterboxDir(), READY_FILE));

interface Pending {
  resolve: (wav: Buffer) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface SpeakOptions {
  signal?: AbortSignal;
  /** É só para ouvir como ela é. */
  sample?: boolean;
}

interface Message {
  ready?: true;
  id?: number;
  wav?: string;
  error?: string;
}

class ChatterboxProcess {
  private child: ChildProcessWithoutNullStreams | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private idle: ReturnType<typeof setTimeout> | null = null;
  /** Encadeia os pedidos: uma frase por vez na placa. */
  private queue: Promise<unknown> = Promise.resolve();

  /** Carrega o modelo, se ainda não carregou. */
  load(idleMs = IDLE_MS): Promise<void> {
    this.ready ??= new Promise<void>((done, fail) => {
      // Só o necessário: o processo não precisa das chaves do app.
      const { SystemRoot, TEMP, PATH, LOCALAPPDATA } = process.env;
      const child = spawn(process.execPath, [resolve("scripts", "chatterbox-worker.mjs"), chatterboxDir()], {
        windowsHide: true,
        env: { SystemRoot, TEMP, PATH, LOCALAPPDATA } as unknown as NodeJS.ProcessEnv,
      });
      this.child = child;
      const timer = setTimeout(() => close(new Error("A voz avançada demorou demais para carregar.")), LOAD_MS);

      let lastError = "";
      const close = (error: Error) => {
        clearTimeout(timer);
        fail(error);
        if (this.child !== child) return;
        this.child = null;
        this.ready = null;
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(error);
        }
        this.pending.clear();
        child.kill();
      };

      createInterface({ input: child.stdout }).on("line", (line) => {
        let message: Message;
        try {
          message = JSON.parse(line) as Message;
        } catch {
          return; // aviso do motor
        }
        if (message.ready) {
          clearTimeout(timer);
          return done();
        }
        const p = this.pending.get(message.id ?? 0);
        if (!p) return;
        this.pending.delete(message.id!);
        clearTimeout(p.timer);
        if (message.wav) p.resolve(Buffer.from(message.wav, "base64"));
        else p.reject(new Error(message.error ?? "A voz avançada não respondeu."));
      });
      child.stderr.on("data", (data: Buffer) => (lastError = data.toString().trim().slice(-300) || lastError));
      child.stdin.on("error", () => {}); // encerrado no meio: tratado em "exit"
      child.on("error", close);
      child.on("exit", () => close(new Error(`A voz avançada foi encerrada.${lastError ? ` ${lastError}` : ""}`)));
    });
    this.rest(idleMs);
    return this.ready;
  }

  private rest(ms: number) {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), ms);
    this.idle.unref();
  }

  synthesize(text: string, { signal, sample = false }: SpeakOptions): Promise<Buffer> {
    const clean = text.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
    const job = this.queue.then(async () => {
      // Quem pediu já desistiu: a vez passa para o próximo.
      signal?.throwIfAborted();
      await this.load(sample ? SAMPLE_IDLE_MS : IDLE_MS);
      const child = this.child;
      if (!child) throw new Error("A voz avançada foi encerrada.");
      const id = this.nextId++;
      return new Promise<Buffer>((done, fail) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          fail(new Error("A voz avançada demorou demais para responder."));
          child.kill(); // volta na próxima frase
        }, SPEAK_MS);
        this.pending.set(id, { resolve: done, reject: fail, timer });
        child.stdin.write(`${JSON.stringify({ id, text: clean })}\n`);
      });
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  stop() {
    if (this.idle) clearTimeout(this.idle);
    this.child?.kill();
  }
}

// Reaproveitado entre recarregamentos do `next dev` (ao mudar a classe, aumente a versão).
const VERSION = 1;
const shared = globalThis as unknown as { chatterbox?: { version: number; process: ChatterboxProcess } };

function current() {
  if (shared.chatterbox?.version === VERSION) return shared.chatterbox.process;
  shared.chatterbox?.process.stop();
  const created = new ChatterboxProcess();
  shared.chatterbox = { version: VERSION, process: created };
  process.once("exit", () => created.stop());
  return created;
}

export const speakWithChatterbox = (text: string, options: SpeakOptions = {}) => current().synthesize(text, options);

/** Deixa o modelo carregado antes da primeira fala. */
export const warmChatterbox = () => current().load();

/** Libera a placa de vídeo. */
export const stopChatterbox = () => shared.chatterbox?.process.stop();

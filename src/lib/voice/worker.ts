import "server-only";
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { resolve } from "node:path";
import { createInterface } from "node:readline";

/**
 * Um modelo carregado num processo próprio (scripts/*-worker.mjs): recebe uma linha
 * de JSON por pedido e devolve outra com o mesmo id.
 */

const LOAD_MS = 60_000;
const JOB_MS = 45_000;
/** Sem uso, libera a memória; carregar de novo leva uns segundos. */
const IDLE_MS = 30 * 60_000;

interface Options {
  /** Como aparece nas mensagens de erro: "A voz avançada". */
  name: string;
  script: string;
  args: () => string[];
}

interface Reply {
  ready?: true;
  id?: number;
  error?: string;
  [field: string]: unknown;
}

interface Pending {
  resolve: (reply: Reply) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface RequestOptions {
  signal?: AbortSignal;
  /** Quanto o modelo fica carregado depois deste pedido. */
  idleMs?: number;
}

class WorkerProcess {
  private child: ChildProcessWithoutNullStreams | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<number, Pending>();
  private nextId = 1;
  private idle: ReturnType<typeof setTimeout> | null = null;
  /** Encadeia os pedidos: um por vez no modelo. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: Options) {}

  /** Carrega o modelo, se ainda não carregou. */
  load(idleMs = IDLE_MS): Promise<void> {
    const { name, script, args } = this.options;
    this.ready ??= new Promise<void>((done, fail) => {
      // Só o necessário: o processo não precisa das chaves do app.
      const { SystemRoot, TEMP, PATH, LOCALAPPDATA } = process.env;
      const child = spawn(process.execPath, [resolve("scripts", script), ...args()], {
        windowsHide: true,
        env: { SystemRoot, TEMP, PATH, LOCALAPPDATA } as unknown as NodeJS.ProcessEnv,
      });
      this.child = child;
      const timer = setTimeout(() => close(new Error(`${name} demorou demais para carregar.`)), LOAD_MS);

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
        let reply: Reply;
        try {
          reply = JSON.parse(line) as Reply;
        } catch {
          return; // aviso do motor
        }
        if (reply.ready) {
          clearTimeout(timer);
          return done();
        }
        const p = this.pending.get(reply.id ?? 0);
        if (!p) return;
        this.pending.delete(reply.id!);
        clearTimeout(p.timer);
        if (reply.error === undefined) p.resolve(reply);
        else p.reject(new Error(reply.error));
      });
      child.stderr.on("data", (data: Buffer) => (lastError = data.toString().trim().slice(-300) || lastError));
      child.stdin.on("error", () => {}); // encerrado no meio: tratado em "exit"
      child.on("error", close);
      child.on("exit", () => close(new Error(`${name} foi encerrada.${lastError ? ` ${lastError}` : ""}`)));
    });
    this.rest(idleMs);
    return this.ready;
  }

  private rest(ms: number) {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => this.stop(), ms);
    this.idle.unref();
  }

  request(payload: object, { signal, idleMs }: RequestOptions = {}): Promise<Reply> {
    const job = this.queue.then(async () => {
      // Quem pediu já desistiu: a vez passa para o próximo.
      signal?.throwIfAborted();
      await this.load(idleMs);
      const child = this.child;
      if (!child) throw new Error(`${this.options.name} foi encerrada.`);
      const id = this.nextId++;
      return new Promise<Reply>((done, fail) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          fail(new Error(`${this.options.name} demorou demais para responder.`));
          child.kill(); // volta no próximo pedido
        }, JOB_MS);
        this.pending.set(id, { resolve: done, reject: fail, timer });
        child.stdin.write(`${JSON.stringify({ ...payload, id })}\n`);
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

// Reaproveitados entre recarregamentos do `next dev` (ao mudar a classe, aumente a versão).
const VERSION = 1;
interface Shared {
  version: number;
  processes: Map<string, WorkerProcess>;
}
const globalForWorkers = globalThis as unknown as { voiceWorkers?: Shared };

function shared() {
  const current = globalForWorkers.voiceWorkers;
  if (current?.version === VERSION) return current;
  for (const worker of current?.processes.values() ?? []) worker.stop();
  const created: Shared = { version: VERSION, processes: new Map() };
  globalForWorkers.voiceWorkers = created;
  process.once("exit", () => {
    for (const worker of created.processes.values()) worker.stop();
  });
  return created;
}

/** O processo de um script, sem abri-lo. */
export function workerFor(options: Options): WorkerProcess {
  const { processes } = shared();
  let worker = processes.get(options.script);
  if (!worker) {
    worker = new WorkerProcess(options);
    processes.set(options.script, worker);
  }
  return worker;
}

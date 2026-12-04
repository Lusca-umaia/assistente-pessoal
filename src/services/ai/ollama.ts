import "server-only";
import axios from "axios";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { env } from "@/lib/env";

/** Liga o Ollama quando ele está desligado (só neste computador). */

const START_TIMEOUT_MS = 20_000;
const POLL_MS = 400;
/** Depois de uma tentativa que falhou, espera antes de tentar de novo. */
const RETRY_AFTER_MS = 60_000;

/** API do Ollama (versão e descarregar o modelo). */
const ollamaApi = axios.create({ baseURL: env.ai.baseUrl });

const isLocal = () => ["127.0.0.1", "localhost", "[::1]"].includes(new URL(env.ai.baseUrl).hostname);

/** O Ollama está respondendo? */
export async function isOllamaUp() {
  try {
    await ollamaApi.get("/api/version", { timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

/** Tira o modelo da memória da placa de vídeo. O Ollama continua no ar. */
export async function unloadLocal() {
  if (env.ai.provider !== "ollama" || !(await isOllamaUp())) return;
  await ollamaApi.post("/api/generate", { model: env.ai.model, keep_alive: 0 }, { timeout: 5000 }).catch(() => {}); // ele sai sozinho depois de um tempo
}

/** Instalação padrão de cada sistema; se não achar, tenta o que estiver no PATH. */
function executable() {
  const candidates =
    process.platform === "win32"
      ? [join(process.env.LOCALAPPDATA ?? "", "Programs", "Ollama", "ollama.exe")]
      : ["/usr/local/bin/ollama", "/opt/homebrew/bin/ollama", "/usr/bin/ollama"];
  return candidates.find((path) => existsSync(path)) ?? "ollama";
}

/** O Ollama não precisa das chaves do app. */
function childEnv() {
  const hidden = /^(GOOGLE_|GEMINI_|NOTION_|AI_|DATABASE_)/;
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !hidden.test(name))) as NodeJS.ProcessEnv;
}

async function start() {
  console.log("[ollama] desligado; iniciando...");
  const { host } = new URL(env.ai.baseUrl);
  let failed: Error | null = null;

  // Independente do servidor: continua rodando se o `next dev` for encerrado.
  const child = spawn(executable(), ["serve"], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: { ...childEnv(), OLLAMA_HOST: host },
  });
  child.once("error", (error) => (failed = error));
  child.unref();

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline && !failed) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    if (await isOllamaUp()) {
      console.log("[ollama] pronto.");
      return true;
    }
  }
  console.warn(`[ollama] não foi possível iniciar${failed ? `: ${(failed as Error).message}` : " a tempo"}.`);
  return false;
}

// No globalThis porque o Next carrega este arquivo mais de uma vez: uma partida só.
const state = ((globalThis as unknown as { ollamaStart?: { job: Promise<boolean> | null; failedAt: number } }).ollamaStart ??= {
  job: null,
  failedAt: 0,
});

/** Garante que o Ollama está no ar. Devolve false se não deu (ou não é o caso). */
export async function ensureOllama(): Promise<boolean> {
  if (!env.ai.autoStart || env.ai.provider !== "ollama" || !isLocal()) return false;
  if (state.job) return state.job;
  if (Date.now() - state.failedAt < RETRY_AFTER_MS) return isOllamaUp();

  state.job = (async () => (await isOllamaUp()) || start())();
  try {
    const ok = await state.job;
    state.failedAt = ok ? 0 : Date.now();
    return ok;
  } finally {
    state.job = null;
  }
}

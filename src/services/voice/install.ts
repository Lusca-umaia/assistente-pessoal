import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { isVoiceId } from "./catalog";
import { isVoiceInstalled, piperDir, piperExe } from "./piper";

/**
 * Baixa o Piper e as vozes das fontes oficiais:
 *   Programa: https://github.com/rhasspy/piper/releases
 *   Vozes:    https://huggingface.co/rhasspy/piper-voices
 */
const RELEASE = "https://github.com/rhasspy/piper/releases/download/2023.11.14-2";
const CATALOG = "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0";

type Progress = (bytes: number) => void;

function piperAsset() {
  const { platform, arch } = process;
  if (platform === "win32") return "piper_windows_amd64.zip";
  if (platform === "darwin") return arch === "arm64" ? "piper_macos_aarch64.tar.gz" : "piper_macos_x64.tar.gz";
  return arch === "arm64" ? "piper_linux_aarch64.tar.gz" : "piper_linux_x86_64.tar.gz";
}

/** Baixa para um arquivo temporário e só troca o nome no fim, conferindo a soma quando houver. */
async function download(url: string, file: string, options: { md5?: string; onBytes?: Progress } = {}) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok || !response.body) throw new Error(`Não foi possível baixar de ${new URL(url).host} (${response.status}).`);

  const part = `${file}.part`;
  const hash = createHash("md5");
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, next) {
      hash.update(chunk);
      options.onBytes?.(chunk.length);
      next(null, chunk);
    },
  });

  try {
    await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), meter, createWriteStream(part));
    if (options.md5 && hash.digest("hex") !== options.md5) throw new Error("O arquivo baixado veio corrompido. Tente de novo.");
    await rename(part, file);
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
}

async function installPiper() {
  if (existsSync(piperExe())) return;
  const dir = piperDir();
  mkdirSync(dir, { recursive: true });

  const asset = piperAsset();
  const archive = join(dir, asset);
  await download(`${RELEASE}/${asset}`, archive);
  await promisify(execFile)("tar", ["-xf", archive, "-C", dir]);
  await rm(archive, { force: true });
}

interface CatalogEntry {
  files: Record<string, { size_bytes: number; md5_digest: string }>;
}

/** Instala o programa (se faltar) e uma voz. `onProgress` recebe de 0 a 1. */
export async function installVoice(id: string, onProgress: (ratio: number) => void = () => {}) {
  if (!isVoiceId(id)) throw new Error(`Nome de voz inválido: ${id} (ex.: pt_BR-faber-medium)`);
  onProgress(0);
  await installPiper();
  if (isVoiceInstalled(id)) return onProgress(1);

  const response = await fetch(`${CATALOG}/voices.json`, { cache: "no-store" });
  if (!response.ok) throw new Error("O catálogo de vozes do Piper não respondeu. Tente de novo.");
  const entry = ((await response.json()) as Record<string, CatalogEntry | undefined>)[id];
  if (!entry) throw new Error(`A voz ${id} não existe no catálogo do Piper.`);

  // O .json primeiro: a voz só conta como instalada com o modelo, que vem por último.
  const files = Object.entries(entry.files)
    .filter(([path]) => /\.onnx(\.json)?$/.test(path))
    .sort(([, a], [, b]) => a.size_bytes - b.size_bytes);
  const total = files.reduce((sum, [, f]) => sum + f.size_bytes, 0);
  const voices = join(piperDir(), "voices");
  mkdirSync(voices, { recursive: true });

  let received = 0;
  for (const [path, { md5_digest }] of files) {
    const name = path.endsWith(".json") ? `${id}.onnx.json` : `${id}.onnx`;
    await download(`${CATALOG}/${path}`, join(voices, name), {
      md5: md5_digest,
      onBytes: (bytes) => onProgress(Math.min(1, (received += bytes) / total)),
    });
  }
}

// --- Downloads em andamento (um por voz, acompanhados pela tela) -----------------

interface Job {
  progress: number;
  error: string | null;
  running: boolean;
}

const jobs = ((globalThis as unknown as { voiceJobs?: Map<string, Job> }).voiceJobs ??= new Map());

export const installJob = (id: string): Job | null => jobs.get(id) ?? null;

/** Começa a baixar em segundo plano; a tela acompanha por `installJob`. */
export function startInstall(id: string) {
  if (jobs.get(id)?.running) return;
  const job: Job = { progress: 0, error: null, running: true };
  jobs.set(id, job);

  void installVoice(id, (ratio) => (job.progress = ratio))
    .then(() => jobs.delete(id))
    .catch((error) => {
      console.warn(`[voz] ${id}:`, error);
      job.error = error instanceof Error ? error.message : "Não foi possível baixar a voz.";
      job.running = false;
    });
}

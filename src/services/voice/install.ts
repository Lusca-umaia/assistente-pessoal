import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync } from "node:fs";
import { copyFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { ADVANCED_VOICE, isVoiceId } from "./catalog";
import { chatterboxDir, chatterboxSupported, isChatterboxInstalled, READY_FILE, stopChatterbox } from "./chatterbox";
import { isPiperVoiceInstalled, piperDir, piperExe } from "./piper";

/**
 * Baixa as vozes das fontes oficiais:
 *   Piper:      https://github.com/rhasspy/piper/releases
 *   Vozes dele: https://huggingface.co/rhasspy/piper-voices
 *   Chatterbox: https://huggingface.co/onnx-community/chatterbox-multilingual-ONNX
 *               https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX (só o decodificador)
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
async function download(url: string, file: string, options: { md5?: string; sha256?: string; onBytes?: Progress } = {}) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok || !response.body) throw new Error(`Não foi possível baixar de ${new URL(url).host} (${response.status}).`);

  const part = `${file}.part`;
  const hash = createHash(options.sha256 ? "sha256" : "md5");
  const expected = options.sha256 ?? options.md5;
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, next) {
      hash.update(chunk);
      options.onBytes?.(chunk.length);
      next(null, chunk);
    },
  });

  try {
    await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), meter, createWriteStream(part));
    if (expected && hash.digest("hex") !== expected) throw new Error("O arquivo baixado veio corrompido. Tente de novo.");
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

const MULTILINGUAL = "https://huggingface.co/onnx-community/chatterbox-multilingual-ONNX/resolve/452d3f434aa592098f1eedac9099f33642ab2da5";
const TURBO = "https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX/resolve/d21799bd0354adb85e348b8a0442a8405110a2cf";

/** Arquivos, tamanhos e somas das versões fixadas acima. */
const CHATTERBOX: [source: string, file: string, bytes: number, sha256: string][] = [
  [MULTILINGUAL, "tokenizer_config.json", 244, "b35967f93e30313d05fc9d520721ca9f671aaa5b3edbb03059aed3ff68b4c4c0"],
  [MULTILINGUAL, "tokenizer.json", 71_798, "29d48c4a178f6af3ad5130097c34744639e9294847b38a7b912c8c68027cb819"],
  [MULTILINGUAL, "onnx/embed_tokens.onnx", 13_286, "f785819ca4f6271262d5bb8971d62796c3a909e3b031982c113dbe83a4c3b854"],
  [MULTILINGUAL, "onnx/embed_tokens.onnx_data", 68_390_912, "2a15f7dd73b2ee47f6edf87740324011594b5a528ed6471ae55e327ed6cad68c"],
  [MULTILINGUAL, "onnx/language_model_q4f16.onnx", 229_388, "3b78e9235be5e2e2a811e482399155cb30415f6d87c98c21d12bf48843fc928f"],
  [MULTILINGUAL, "onnx/language_model_q4f16.onnx_data", 304_737_408, "bdbc79504d20742b5d028074b4f1cdca8872e013fdfbbcea6b8b03154fe85a42"],
  [MULTILINGUAL, "onnx/speech_encoder.onnx", 1_184_608, "8f1c8a0f89b77bf9cd5dd8f2e034eb2c79dc00fe70d41196b28c257643b00ccb"],
  [MULTILINGUAL, "onnx/speech_encoder.onnx_data", 591_274_880, "92f8f290fc9720e169bc2412c507209e20b03f6564bc3243739e25c56f7dfb8f"],
  [TURBO, "onnx/conditional_decoder_fp16.onnx", 2_104_016, "cbdc0281548eb90a02fa2430647237df63fa0cb695e42b91c10b860b9b6d2230"],
  [TURBO, "onnx/conditional_decoder_fp16.onnx_data", 384_019_328, "c6c3e79e6ff86bc41f77381a3d67b8edaa16b13e43a2700ca8159d0894bd594a"],
];
/** O motor, em versões testadas. */
const RUNTIME = ["onnxruntime-node@1.30.0", "@huggingface/tokenizers@0.2.0"];
/** Quanto da barra fica para o motor, que o npm baixa sem dizer o tamanho. */
const RUNTIME_SHARE = 0.15;

async function sha256Of(file: string) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

/** Instala o motor na pasta da voz, sem rodar scripts de instalação. */
function installRuntime(dir: string) {
  return new Promise<void>((done, fail) => {
    // O npm não precisa das chaves do app.
    const hidden = /^(GOOGLE_|GEMINI_|NOTION_|AI_|DATABASE_)/;
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !hidden.test(name))) as NodeJS.ProcessEnv;
    // Tudo aqui é constante: nada da pessoa entra na linha de comando.
    const child = spawn(`npm install --ignore-scripts --no-audit --no-fund --save-exact ${RUNTIME.join(" ")}`, { cwd: dir, env, shell: true, windowsHide: true, stdio: "ignore" });
    child.on("error", fail);
    child.on("exit", (code) => (code === 0 ? done() : fail(new Error("O npm não conseguiu baixar o motor da voz. Tente de novo."))));
  });
}

async function installChatterbox(onProgress: (ratio: number) => void) {
  if (!chatterboxSupported()) throw new Error("A voz avançada só roda no Windows.");
  if (isChatterboxInstalled()) return onProgress(1);
  const dir = chatterboxDir();
  mkdirSync(join(dir, "model", "onnx"), { recursive: true });

  const total = CHATTERBOX.reduce((sum, [, , bytes]) => sum + bytes, 0);
  let received = 0;
  const advance = (bytes: number) => onProgress(Math.min(1, (received += bytes) / total) * (1 - RUNTIME_SHARE));
  for (const [source, name, bytes, sha256] of CHATTERBOX) {
    const file = join(dir, "model", name);
    // Já baixado numa tentativa anterior.
    if (existsSync(file) && (await sha256Of(file)) === sha256) advance(bytes);
    else await download(`${source}/${name}`, file, { sha256, onBytes: advance });
  }
  await writeFile(join(dir, "package.json"), '{"private":true}');
  await installRuntime(dir);
  await copyFile(resolve("scripts", "chatterbox-reference.wav"), join(dir, "reference.wav"));
  await writeFile(join(dir, READY_FILE), JSON.stringify({ runtime: RUNTIME }));
}

/** Apaga a voz avançada e libera o espaço. */
export async function removeChatterbox() {
  stopChatterbox();
  // O processo leva um instante para soltar os arquivos.
  await rm(chatterboxDir(), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}

/** Instala o programa (se faltar) e uma voz. `onProgress` recebe de 0 a 1. */
export async function installVoice(id: string, onProgress: (ratio: number) => void = () => {}) {
  if (id === ADVANCED_VOICE) return installChatterbox(onProgress);
  if (!isVoiceId(id)) throw new Error(`Nome de voz inválido: ${id} (ex.: pt_BR-faber-medium)`);
  onProgress(0);
  await installPiper();
  if (isPiperVoiceInstalled(id)) return onProgress(1);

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

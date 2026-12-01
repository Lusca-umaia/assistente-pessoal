import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync } from "node:fs";
import { copyFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { ADVANCED_VOICE, isKokoro, isVoiceId, KOKORO_SET } from "./catalog";
import { chatterboxDir, chatterboxSupported, isChatterboxInstalled, READY_FILE, stopChatterbox } from "./chatterbox";
import { isKokoroInstalled, kokoroDir, kokoroSupported } from "./kokoro";
import { isParakeetInstalled, parakeetDir, parakeetSupported } from "./parakeet";
import { isPiperVoiceInstalled, piperDir, piperExe } from "./piper";

/**
 * Baixa as vozes e a escuta, em versões fixadas:
 *   Piper:      https://github.com/rhasspy/piper/releases
 *   Vozes dele: https://huggingface.co/rhasspy/piper-voices
 *   Chatterbox: https://huggingface.co/onnx-community/chatterbox-multilingual-ONNX
 *               https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX (só o decodificador)
 *   Kokoro:     https://huggingface.co/csukuangfj/kokoro-multi-lang-v1_0
 *   Parakeet:   https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8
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

type ModelFile = [source: string, file: string, bytes: number, sha256: string];

/** Arquivos, tamanhos e somas das versões fixadas acima. */
const CHATTERBOX: ModelFile[] = [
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

const KOKORO_SOURCE = "https://huggingface.co/csukuangfj/kokoro-multi-lang-v1_0/resolve/f7b96bb6bef5c5da4d3aa4f4e0498fbbf62dc78b";
const KOKORO: ModelFile[] = [
  [KOKORO_SOURCE, "tokens.txt", 687, "6ebb6bb288f20f3ae8d004d3c2ca27697da27c037d75e81a60e2a6a663f95425"],
  [KOKORO_SOURCE, "voices.bin", 28_200_960, "1c5a5b983d3d50d8586d437a51f3faa2da7919ce76a013c081e65671a3447c29"],
  [KOKORO_SOURCE, "model.onnx", 325_560_556, "b40f62b166ac8164b0627ef48a0b358eda0985e272fb03ef5252e7206305da11"],
];

const PARAKEET_SOURCE = "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/ed5d745623472f97cfc2e6c2916ee248798fc5a8";
const PARAKEET: ModelFile[] = [
  [PARAKEET_SOURCE, "tokens.txt", 93_939, "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d"],
  [PARAKEET_SOURCE, "joiner.int8.onnx", 6_355_277, "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98"],
  [PARAKEET_SOURCE, "decoder.int8.onnx", 11_845_274, "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5"],
  [PARAKEET_SOURCE, "encoder.int8.onnx", 652_282_294, "1afbe69c1ffdabee94755f42e4daf1d93549131a3da11356bda84fcef0f2c479"],
];

/** Os motores, em versões testadas. */
const CHATTERBOX_RUNTIME = ["onnxruntime-node@1.30.0", "@huggingface/tokenizers@0.2.0"];
const KOKORO_RUNTIME = ["onnxruntime-node@1.30.0", "koffi@3.4.0"];
const PARAKEET_RUNTIME = ["sherpa-onnx-node@1.13.8"];
/** Quanto da barra fica para o motor, que o npm baixa sem dizer o tamanho. */
const RUNTIME_SHARE = 0.15;

async function sha256Of(file: string) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

/** Instala o motor na pasta do modelo, sem rodar scripts de instalação. */
function installRuntime(dir: string, packages: string[]) {
  return new Promise<void>((done, fail) => {
    // O npm não precisa das chaves do app.
    const hidden = /^(GOOGLE_|GEMINI_|NOTION_|AI_|DATABASE_)/;
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !hidden.test(name))) as NodeJS.ProcessEnv;
    // Tudo aqui é constante: nada da pessoa entra na linha de comando.
    const child = spawn(`npm install --ignore-scripts --no-audit --no-fund --save-exact ${packages.join(" ")}`, { cwd: dir, env, shell: true, windowsHide: true, stdio: "ignore" });
    child.on("error", fail);
    child.on("exit", (code) => (code === 0 ? done() : fail(new Error("O npm não conseguiu baixar o motor. Tente de novo."))));
  });
}

/** Baixa os arquivos de um modelo e o motor dele. Quem chama marca como pronto. */
async function installModel(dir: string, files: ModelFile[], runtime: string[], onProgress: (ratio: number) => void) {
  const total = files.reduce((sum, [, , bytes]) => sum + bytes, 0);
  let received = 0;
  const advance = (bytes: number) => onProgress(Math.min(1, (received += bytes) / total) * (1 - RUNTIME_SHARE));
  for (const [source, name, bytes, sha256] of files) {
    const file = join(dir, "model", name);
    mkdirSync(dirname(file), { recursive: true });
    // Já baixado numa tentativa anterior.
    if (existsSync(file) && (await sha256Of(file)) === sha256) advance(bytes);
    else await download(`${source}/${name}`, file, { sha256, onBytes: advance });
  }
  await writeFile(join(dir, "package.json"), '{"private":true}');
  await installRuntime(dir, runtime);
  // O onnxruntime traz os binários de todos os sistemas; só o deste interessa.
  const binaries = join(dir, "node_modules", "onnxruntime-node", "bin");
  for (const version of existsSync(binaries) ? readdirSync(binaries) : []) {
    for (const system of readdirSync(join(binaries, version))) {
      if (system !== process.platform) await rm(join(binaries, version, system), { recursive: true, force: true });
    }
  }
}

const markReady = (dir: string, runtime: string[]) => writeFile(join(dir, READY_FILE), JSON.stringify({ runtime }));

async function installChatterbox(onProgress: (ratio: number) => void) {
  if (!chatterboxSupported()) throw new Error("A voz avançada só roda no Windows.");
  if (isChatterboxInstalled()) return onProgress(1);
  const dir = chatterboxDir();
  await installModel(dir, CHATTERBOX, CHATTERBOX_RUNTIME, onProgress);
  await copyFile(resolve("scripts", "chatterbox-reference.wav"), join(dir, "reference.wav"));
  await markReady(dir, CHATTERBOX_RUNTIME);
}

async function installKokoro(onProgress: (ratio: number) => void) {
  if (!kokoroSupported()) throw new Error("As vozes do Kokoro só rodam no Windows.");
  if (isKokoroInstalled()) return onProgress(1);
  await installPiper(); // traz o espeak-ng
  await installModel(kokoroDir(), KOKORO, KOKORO_RUNTIME, onProgress);
  await markReady(kokoroDir(), KOKORO_RUNTIME);
}

async function installParakeet(onProgress: (ratio: number) => void) {
  if (!parakeetSupported()) throw new Error("O reconhecimento neste computador só roda no Windows.");
  if (isParakeetInstalled()) return onProgress(1);
  await installModel(parakeetDir(), PARAKEET, PARAKEET_RUNTIME, onProgress);
  await markReady(parakeetDir(), PARAKEET_RUNTIME);
}

/** Apaga a voz avançada e libera o espaço. */
export async function removeChatterbox() {
  stopChatterbox();
  // O processo leva um instante para soltar os arquivos.
  await rm(chatterboxDir(), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}

/** Nome da escuta, para baixar. */
export const LISTENER = "parakeet";

/** Instala o programa (se faltar) e uma voz, ou a escuta. `onProgress` recebe de 0 a 1. */
export async function installVoice(id: string, onProgress: (ratio: number) => void = () => {}) {
  if (id === LISTENER) return installParakeet(onProgress);
  if (id === KOKORO_SET || isKokoro(id)) return installKokoro(onProgress);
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

/** As vozes do Kokoro são baixadas juntas. */
const jobKey = (id: string) => (isKokoro(id) ? KOKORO_SET : id);

export const installJob = (id: string): Job | null => jobs.get(jobKey(id)) ?? null;

/** Começa a baixar em segundo plano; a tela acompanha por `installJob`. */
export function startInstall(id: string) {
  id = jobKey(id);
  if (jobs.get(id)?.running) return;
  const job: Job = { progress: 0, error: null, running: true };
  jobs.set(id, job);

  void installVoice(id, (ratio) => (job.progress = ratio))
    .then(() => jobs.delete(id))
    .catch((error) => {
      console.warn(`[voz] ${id}:`, error);
      job.error = error instanceof Error ? error.message : "Não foi possível baixar.";
      job.running = false;
    });
}

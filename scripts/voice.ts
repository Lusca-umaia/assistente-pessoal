/**
 * Instala a voz local do Jarvis (Piper TTS, código aberto, roda offline).
 *   npm run voice:install            → Piper + voz padrão (pt_BR-faber-medium)
 *   npm run voice:install -- <voz>   → outra voz do catálogo, ex.: pt_BR-cadu-medium
 *
 * Fontes oficiais:
 *   Programa: https://github.com/rhasspy/piper/releases
 *   Vozes:    https://huggingface.co/rhasspy/piper-voices
 */
import { execFileSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PIPER_RELEASE = "2023.11.14-2";
const DIR = process.env.PIPER_DIR || ".voice";
const VOICE = process.argv[2] || process.env.PIPER_VOICE || "pt_BR-faber-medium";

function piperAsset() {
  const { platform, arch } = process;
  if (platform === "win32") return "piper_windows_amd64.zip";
  if (platform === "darwin") return arch === "arm64" ? "piper_macos_aarch64.tar.gz" : "piper_macos_x64.tar.gz";
  return arch === "arm64" ? "piper_linux_aarch64.tar.gz" : "piper_linux_x86_64.tar.gz";
}

/** "pt_BR-faber-medium" → "pt/pt_BR/faber/medium/pt_BR-faber-medium". */
function voicePath(voice: string) {
  const match = voice.match(/^(([a-z]{2,3})_[A-Z]{2})-(.+)-(x_low|low|medium|high)$/);
  if (!match) throw new Error(`Nome de voz inválido: ${voice} (ex.: pt_BR-faber-medium)`);
  const [, locale, lang, name, quality] = match;
  return `${lang}/${locale}/${name}/${quality}/${voice}`;
}

async function download(url: string, file: string) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Falha ao baixar ${url}: ${response.status}`);
  const total = Number(response.headers.get("content-length") ?? 0);
  let received = 0;
  let lastPct = -1;

  const body = Readable.fromWeb(response.body as import("node:stream/web").ReadableStream);
  body.on("data", (chunk: Buffer) => {
    received += chunk.length;
    const pct = total ? Math.floor((received / total) * 100) : 0;
    if (pct !== lastPct && pct % 10 === 0) {
      lastPct = pct;
      process.stdout.write(`  ${pct}% (${(received / 1e6).toFixed(1)} MB)\n`);
    }
  });
  await pipeline(body, createWriteStream(file));
}

async function main() {
  mkdirSync(join(DIR, "voices"), { recursive: true });

  // 1. Programa
  const exe = join(DIR, "piper", process.platform === "win32" ? "piper.exe" : "piper");
  if (existsSync(exe)) {
    console.log(`Piper já instalado em ${exe}`);
  } else {
    const asset = piperAsset();
    const archive = join(DIR, asset);
    console.log(`Baixando o Piper (${asset})...`);
    await download(`https://github.com/rhasspy/piper/releases/download/${PIPER_RELEASE}/${asset}`, archive);
    console.log("Extraindo...");
    execFileSync("tar", ["-xf", archive, "-C", DIR], { stdio: "inherit" });
    rmSync(archive);
  }

  // 2. Voz
  const base = `https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/${voicePath(VOICE)}`;
  for (const ext of [".onnx.json", ".onnx"]) {
    const file = join(DIR, "voices", `${VOICE}${ext}`);
    if (existsSync(file)) continue;
    console.log(`Baixando a voz ${VOICE}${ext}...`);
    await download(base + ext, file);
  }

  console.log(`\nPronto. Voz "${VOICE}" instalada em ${DIR}.`);
  if (VOICE !== (process.env.PIPER_VOICE || "pt_BR-faber-medium")) {
    console.log(`Para usá-la, coloque PIPER_VOICE=${VOICE} no .env.local e reinicie o servidor.`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

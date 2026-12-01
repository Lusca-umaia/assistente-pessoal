/**
 * Reconhecimento de fala (Parakeet TDT 0.6B v3, da NVIDIA) no processador. Aberto por
 * src/services/voice/parakeet.ts: cada linha recebida é um JSON {id, audio, rate}, com o
 * áudio em base64 (16 bits, um canal); cada linha devolvida, {ready}, {id, texts} ou {id, error}.
 * Com `context`, um áudio curto é ouvido de dois jeitos: sozinho e depois de uma frase em português.
 *
 * Uso: node scripts/parakeet-worker.mjs <pasta da instalação>
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const dir = process.argv[2];
const require = createRequire(join(dir, "package.json"));
const sherpa = require("sherpa-onnx-node");
const model = (name) => join(dir, "model", name);

const recognizer = new sherpa.OfflineRecognizer({
  featConfig: { sampleRate: 16_000, featureDim: 80 },
  modelConfig: {
    transducer: { encoder: model("encoder.int8.onnx"), decoder: model("decoder.int8.onnx"), joiner: model("joiner.int8.onnx") },
    tokens: model("tokens.txt"),
    modelType: "nemo_transducer",
    numThreads: Math.min(4, availableParallelism()),
    provider: "cpu",
  },
});

const toSamples = (bytes) => Float32Array.from({ length: bytes.length >> 1 }, (_, i) => bytes.readInt16LE(i * 2) / 32768);

/**
 * O modelo adivinha o idioma, e numa palavra só erra ("fecha" vira "fashion"). Esta frase
 * sintética, feita com o Kokoro, vem antes e é retirada do texto.
 */
const CONTEXT = { text: "certo entao e isso", words: 4, rate: 16_000, samples: toSamples(readFileSync(new URL("./parakeet-context.wav", import.meta.url)).subarray(44)) };
const SHORT_SECONDS = 2.5;
const PAUSE_SECONDS = 0.3;

const plain = (text) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, "");

function hear(...pieces) {
  const stream = recognizer.createStream();
  for (const { rate, samples } of pieces) stream.acceptWaveform({ sampleRate: rate, samples });
  recognizer.decode(stream);
  return recognizer.getResult(stream).text.trim();
}

/** Muda para 16 kHz: os trechos ouvidos juntos precisam da mesma taxa. */
function resample(samples, rate) {
  const ratio = rate / CONTEXT.rate;
  return Float32Array.from({ length: Math.floor(samples.length / ratio) }, (_, i) => {
    const k = Math.floor(i * ratio);
    return samples[k] + ((samples[k + 1] ?? samples[k]) - samples[k]) * (i * ratio - k);
  });
}

function transcribe(audio, rate, context) {
  const samples = toSamples(Buffer.from(audio, "base64"));
  const texts = [hear({ rate, samples })];
  if (context && samples.length / rate <= SHORT_SECONDS) {
    const pause = new Float32Array(CONTEXT.rate * PAUSE_SECONDS);
    const words = hear(CONTEXT, { rate: CONTEXT.rate, samples: pause }, { rate: CONTEXT.rate, samples: resample(samples, rate) }).split(/\s+/);
    if (plain(words.slice(0, CONTEXT.words).join(" ")) === CONTEXT.text) texts.push(words.slice(CONTEXT.words).join(" "));
  }
  return texts;
}

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
send({ ready: true });

createInterface({ input: process.stdin })
  .on("line", (line) => {
    const { id, audio, rate, context } = JSON.parse(line);
    try {
      send({ id, texts: transcribe(audio, rate, context) });
    } catch (error) {
      send({ id, error: error instanceof Error ? error.message : String(error) });
    }
  })
  .on("close", () => process.exit(0));

/**
 * Kokoro no processador. Aberto por src/services/voice/kokoro.ts: cada linha recebida é um
 * JSON {id, text, mix, speed}; cada linha devolvida, {ready}, {id, wav} ou {id, error}.
 *
 * Uso: node scripts/kokoro-worker.mjs <pasta da instalação> <pasta do Piper, com o espeak-ng>
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const [, , dir, espeakDir] = process.argv;
const require = createRequire(join(dir, "package.json"));
const ort = require("onnxruntime-node");
const koffi = require("koffi");

const model = (name) => join(dir, "model", name);

const SAMPLE_RATE = 24_000;
/** Amostras de estilo por voz (uma por tamanho de frase) e o tamanho de cada uma. */
const STYLES = 510;
const STYLE_SIZE = 256;
/** A primeira metade do estilo é o timbre; a segunda, o ritmo e a entonação. */
const TIMBRE_SIZE = 128;
/** Frases curtas saem juntas até aqui: o ritmo fica mais natural e cabe no modelo. */
const GROUP_CHARS = 350;
const VOLUME = 0.1;

/** Posição de cada voz no arquivo. */
const VOICES = { george: 26, dora: 42, alex: 43, santa: 44 };

/** Sons que o Kokoro aprendeu como um símbolo só; o espeak-ng os marca com "^" (github.com/hexgrad/misaki). */
const JOINED = [
  ["a^ɪ", "I"],
  ["a^ʊ", "W"],
  ["d^z", "ʣ"],
  ["d^ʒ", "ʤ"],
  ["e^ɪ", "A"],
  ["o^ʊ", "O"],
  ["s^s", "S"],
  ["t^s", "ʦ"],
  ["t^ʃ", "ʧ"],
  ["ɔ^ɪ", "Y"],
  ["ə^ʊ", "Q"],
];

/** Nomes e estrangeirismos que o espeak-ng lê errado, já em sons. */
const PRONUNCIATION = {
  jarvis: "ʤˈaɾvis",
  gmail: "ʤimˈAl",
  email: "imˈAw",
  emails: "imˈAws",
  "e-mail": "imˈAw",
  "e-mails": "imˈAws",
  feedback: "fˈidbɛk",
  meeting: "mˈiʧiŋ",
  notion: "nˈoʃõ",
  google: "ɡˈuɡow",
  gemini: "ʤˈɛminI",
  whatsapp: "wˌɔtsˈapi",
  online: "õlˈIni",
  offline: "ɔflˈIni",
  deadline: "dɛdlˈIni",
  github: "ɡˌitˈabi",
  software: "sˈɔftwɛɾ",
  site: "sˈIʧi",
  link: "lˈiŋki",
};
const KNOWN_WORD = new RegExp(`(?<![\\p{L}\\d])(${Object.keys(PRONUNCIATION).sort((a, b) => b.length - a.length).join("|")})(?![\\p{L}\\d])`, "giu");

// espeak-ng: texto → sons (IPA), com "^" ligando os que formam um só.
const lib = koffi.load(join(espeakDir, "espeak-ng.dll"));
const initialize = lib.func("int espeak_Initialize(int, int, str, int)");
const setVoice = lib.func("int espeak_SetVoiceByName(str)");
const textToPhonemes = lib.func("str espeak_TextToPhonemes(_Inout_ void **, int, int)");
const UTF8 = 1;
const IPA_WITH_TIE = 0x02 | 0x80 | ("^".charCodeAt(0) << 8);
if (initialize(2, 0, espeakDir, 0) < 0 || setVoice("pt-br") !== 0) throw new Error("O espeak-ng não abriu.");

function sounds(text) {
  const bytes = Buffer.from(`${text}\0`, "utf8");
  const memory = koffi.alloc("uint8_t", bytes.length);
  try {
    koffi.encode(memory, koffi.array("uint8_t", bytes.length), [...bytes]);
    const rest = [memory];
    const clauses = [];
    while (rest[0]) clauses.push(textToPhonemes(rest, UTF8, IPA_WITH_TIE));
    // "(en)" e "(pt-br)" marcam troca de idioma.
    return clauses.join(" ").replace(/\([a-z-]+\)/g, "").trim();
  } finally {
    koffi.free(memory);
  }
}

/** Texto → sons na notação do treino, com a pontuação no lugar. */
function phonemes(text) {
  const pieces = text.replace(/[«»]/g, '"').split(/([;:,.!?…—"“”()]+)/u);
  let out = "";
  for (const [i, piece] of pieces.entries()) {
    if (i % 2 === 1) out += piece;
    else if (!piece.trim()) out += piece && " ";
    else {
      const words = piece.split(KNOWN_WORD).map((part, k) => (k % 2 === 1 ? PRONUNCIATION[part.toLowerCase()] : part.trim() && sounds(part)));
      out += `${/^\s/.test(piece) ? " " : ""}${words.filter(Boolean).join(" ")}${/\s$/.test(piece) ? " " : ""}`;
    }
  }
  for (const [from, to] of JOINED) out = out.replaceAll(from, to);
  return out.normalize("NFD").replace(/[\^-]/g, "").replace(/\s+/g, " ").trim();
}

const vocabulary = new Map(
  readFileSync(model("tokens.txt"), "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => [line.slice(0, line.lastIndexOf(" ")), Number(line.slice(line.lastIndexOf(" ") + 1))]),
);

const file = readFileSync(model("voices.bin"));
const styles = new Float32Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));

/** Mistura de vozes para uma frase de certo tamanho: {alex: 0.5, santa: 0.5}. */
function blend(weights, length) {
  const out = new Float32Array(STYLE_SIZE);
  for (const [name, weight] of Object.entries(weights)) {
    const at = (VOICES[name] * STYLES + length) * STYLE_SIZE;
    for (let i = 0; i < STYLE_SIZE; i++) out[i] += styles[at + i] * weight;
  }
  return out;
}

const session = await ort.InferenceSession.create(model("model.onnx"), {
  executionProviders: ["cpu"],
  intraOpNumThreads: Math.min(6, availableParallelism()),
  logSeverityLevel: 3,
});

async function speakGroup(text, mix, speed) {
  const ids = [...phonemes(text)].flatMap((sound) => vocabulary.get(sound) ?? []).slice(0, STYLES - 2);
  if (ids.length === 0) return new Float32Array(0);
  const tokens = [0, ...ids, 0];
  const style = blend(mix.timbre, ids.length - 1);
  style.set(blend(mix.rhythm, ids.length - 1).subarray(TIMBRE_SIZE), TIMBRE_SIZE);
  const { audio } = await session.run({
    tokens: new ort.Tensor("int64", BigInt64Array.from(tokens, BigInt), [1, tokens.length]),
    style: new ort.Tensor("float32", style, [1, STYLE_SIZE]),
    speed: new ort.Tensor("float32", Float32Array.of(speed), [1]),
  });
  return level(audio.data);
}

/** Mesmo volume entre as frases, sem estourar e sem estalo nas pontas. */
function level(samples) {
  let energy = 0;
  let peak = 0;
  for (const s of samples) {
    energy += s * s;
    peak = Math.max(peak, Math.abs(s));
  }
  const gain = Math.min(VOLUME / (Math.sqrt(energy / samples.length) || 1), 0.95 / (peak || 1));
  return Float32Array.from(samples, (s, i) => s * gain * Math.min(1, i / 120, (samples.length - 1 - i) / 240));
}

function toWav(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const b = Buffer.alloc(44 + total * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + total * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SAMPLE_RATE, 24);
  b.writeUInt32LE(SAMPLE_RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(total * 2, 40);
  let at = 44;
  for (const part of parts) for (const s of part) at = b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s * 32767))), at);
  return b;
}

async function speak({ text, mix, speed }) {
  const groups = [];
  for (const sentence of text.split(/(?<=[.!?…]) /)) {
    const last = groups.length - 1;
    if (last >= 0 && groups[last].length + sentence.length < GROUP_CHARS) groups[last] += ` ${sentence}`;
    else groups.push(sentence);
  }
  const parts = [];
  for (const group of groups) parts.push(await speakGroup(group, mix, speed));
  if (parts.every((part) => part.length === 0)) throw new Error("A voz não gerou fala.");
  return toWav(parts);
}

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
send({ ready: true });

let queue = Promise.resolve();
createInterface({ input: process.stdin })
  .on("line", (line) => {
    queue = queue.then(async () => {
      const job = JSON.parse(line);
      try {
        send({ id: job.id, wav: (await speak(job)).toString("base64") });
      } catch (error) {
        send({ id: job.id, error: error instanceof Error ? error.message : String(error) });
      }
    });
  })
  .on("close", () => process.exit(0));

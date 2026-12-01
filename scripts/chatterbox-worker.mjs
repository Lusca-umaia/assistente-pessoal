/**
 * Voz avançada (Chatterbox Multilingual) na placa de vídeo. Roda num processo
 * próprio, aberto por src/services/voice/chatterbox.ts: cada linha recebida é um
 * JSON {id, text}; cada linha devolvida, {ready}, {id, wav} ou {id, error}.
 *
 * Uso: node scripts/chatterbox-worker.mjs <pasta da instalação>
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createInterface } from "node:readline";

const dir = process.argv[2];
const require = createRequire(join(dir, "package.json"));
const ort = require("onnxruntime-node");
const { Tokenizer } = require("@huggingface/tokenizers");

const model = (name) => join(dir, "model", name);
const json = (name) => JSON.parse(readFileSync(model(name), "utf8"));

const SAMPLE_RATE = 24_000;
const LAYERS = 30;
const HEADS = 16;
const HEAD_DIM = 64;
/** Marcadores do texto e da fala. */
const EXAGGERATION = 6563;
const START_TEXT = 255;
const STOP_TEXT = 0;
const START_SPEECH = 6561;
const STOP_SPEECH = 6562;
const SILENCE = 4299;
const LANGUAGE = "[pt]";

const EXPRESSION = 0.5;
const GUIDANCE = 0.5;
const REPETITION_PENALTY = 1.2;
const TEMPERATURE = 0.4;
const MIN_P = 0.1;
/** 25 por segundo de fala. */
const MAX_TOKENS = 600;
const REFERENCE_SECONDS = 10;

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);

const ints = (values, dims) => new ort.Tensor("int64", BigInt64Array.from(values, BigInt), dims);

/** .wav de 16 bits ou ponto flutuante, em 24 kHz e um canal. */
function readWav(file) {
  const b = readFileSync(file);
  let at = 12;
  let format = null;
  while (b.toString("ascii", at, at + 4) !== "data") {
    if (b.toString("ascii", at, at + 4) === "fmt ") format = { float: b.readUInt16LE(at + 8) === 3, channels: b.readUInt16LE(at + 10), rate: b.readUInt32LE(at + 12), bytes: b.readUInt16LE(at + 22) / 8 };
    at += 8 + b.readUInt32LE(at + 4);
  }
  const size = Math.min(b.readUInt32LE(at + 4), b.length - at - 8);
  at += 8;
  const step = format.bytes * format.channels;
  const source = Float32Array.from({ length: Math.floor(size / step) }, (_, i) =>
    format.float ? b.readFloatLE(at + i * step) : b.readInt16LE(at + i * step) / 32768,
  );
  const ratio = format.rate / SAMPLE_RATE;
  return Float32Array.from({ length: Math.min(SAMPLE_RATE * REFERENCE_SECONDS, Math.floor(source.length / ratio)) }, (_, i) => {
    const k = Math.floor(i * ratio);
    return source[k] + ((source[k + 1] ?? source[k]) - source[k]) * (i * ratio - k);
  });
}

function toWav(samples) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SAMPLE_RATE, 24);
  b.writeUInt32LE(SAMPLE_RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  return b;
}

/** O próximo trecho de fala: sem repetir demais, entre os que fazem sentido. */
function pick(logits, said) {
  for (const id of said) logits[id] = logits[id] < 0 ? logits[id] * REPETITION_PENALTY : logits[id] / REPETITION_PENALTY;
  let best = -Infinity;
  for (const value of logits) if (value > best) best = value;
  // Probabilidade relativa à do mais provável: o corte é direto.
  const options = [];
  let total = 0;
  for (let id = 0; id < logits.length; id++) {
    const weight = Math.exp((logits[id] - best) / TEMPERATURE);
    if (weight < MIN_P || (id >= START_SPEECH && id !== STOP_SPEECH)) continue;
    total += weight;
    options.push([id, total]);
  }
  const at = Math.random() * total;
  return (options.find(([, sum]) => sum >= at) ?? options.at(-1))[0];
}

const gpu = { executionProviders: ["webgpu"], logSeverityLevel: 3 };
const cpu = { executionProviders: ["cpu"], logSeverityLevel: 3 };
const directml = (deviceId) => ({ executionProviders: [{ name: "dml", deviceId }], logSeverityLevel: 3 });

/** Um modelo ONNX só com contas (multiplicações em série), para medir cada placa. */
function matMulModel() {
  const varint = (n) => (n < 128 ? [n] : [(n & 127) | 128, ...varint(n >> 7)]);
  const field = (n, bytes) => [...varint((n << 3) | 2), ...varint(bytes.length), ...bytes];
  const number = (n, value) => [...varint(n << 3), ...varint(value)];
  const text = (n, value) => field(n, [...Buffer.from(value)]);
  const dim = field(1, text(2, "n"));
  const value = (name) => [...text(1, name), ...field(2, field(1, [...number(1, 1), ...field(2, [...dim, ...dim])]))];
  const chain = ["a", "c0", "c1", "c2", "c3", "c4", "c5", "c6", "c"];
  const nodes = chain.slice(1).flatMap((to, i) => field(1, [...text(1, chain[i]), ...text(1, "b"), ...text(2, to), ...text(4, "MatMul")]));
  const graph = [...nodes, ...text(2, "g"), ...field(11, value("a")), ...field(11, value("b")), ...field(12, value("c"))];
  return Uint8Array.from([...number(1, 8), ...field(7, graph), ...field(8, number(2, 13))]);
}

/** A ordem das placas muda com a energia e os monitores: mede em vez de supor. */
async function fastestDevice() {
  const bytes = matMulModel();
  const size = 1536;
  const matrix = new ort.Tensor("float32", new Float32Array(size * size).fill(1 / size), [size, size]);
  let best = { id: 0, ms: Infinity };
  for (let id = 0; id < 4; id++) {
    try {
      const session = await ort.InferenceSession.create(bytes, directml(id));
      await session.run({ a: matrix, b: matrix }); // a primeira prepara a placa
      const start = performance.now();
      for (let i = 0; i < 3; i++) await session.run({ a: matrix, b: matrix });
      const ms = performance.now() - start;
      await session.release();
      if (ms < best.ms) best = { id, ms };
    } catch {
      // Não há placa com este número.
    }
  }
  return best.id;
}

const tokenizer = new Tokenizer(json("tokenizer.json"), json("tokenizer_config.json"));
const speechEncoder = await ort.InferenceSession.create(model("onnx/speech_encoder.onnx"), cpu);
const [embed, language, decoder] = await Promise.all([
  ort.InferenceSession.create(model("onnx/embed_tokens.onnx"), cpu),
  // O que o modelo já leu fica na placa: copiar de volta a cada passo custaria mais que a conta.
  ort.InferenceSession.create(model("onnx/language_model_q4f16.onnx"), {
    ...gpu,
    preferredOutputLocation: Object.fromEntries(Array.from({ length: LAYERS * 2 }, (_, i) => [`present.${i >> 1}.${i % 2 ? "value" : "key"}`, "gpu-buffer"])),
  }),
  // O WebGPU erra a conta deste, em meia precisão; o DirectML acerta.
  ort.InferenceSession.create(model("onnx/conditional_decoder_fp16.onnx"), directml(await fastestDevice())),
]);

// A voz de referência só é lida uma vez.
const reference = readWav(join(dir, "reference.wav"));
const voice = await speechEncoder.run({ audio_values: new ort.Tensor("float32", reference, [1, reference.length]) });
await speechEncoder.release();

async function speak(text) {
  const body = tokenizer.encode(`${LANGUAGE}${text.toLowerCase().normalize("NFKD")}`, { add_special_tokens: false }).ids;
  const ids = [EXAGGERATION, START_TEXT, ...body, STOP_TEXT, START_SPEECH, START_SPEECH];
  const exaggeration = new ort.Tensor("float32", Float32Array.of(EXPRESSION), [1]);

  const prompt = (
    await embed.run({ input_ids: ints(ids, [1, ids.length]), position_ids: ints(ids.map((id, i) => (id >= START_SPEECH ? 0 : i - 1)), [1, ids.length]), exaggeration })
  ).inputs_embeds;
  const features = voice.audio_features;
  const width = features.dims[2];
  let length = features.dims[1] + prompt.dims[1];
  // Duas versões: com o texto e sem ele. A diferença entre as duas puxa a fala para o que está escrito.
  const joined = new Float32Array(2 * length * width);
  for (const at of [0, length * width]) {
    joined.set(features.data, at);
    joined.set(prompt.data, at + features.data.length);
  }
  const withoutText = length * width + features.data.length;
  joined.fill(0, withoutText + width, withoutText + (ids.length - 2) * width);
  let inputs = new ort.Tensor("float32", joined, [2, length, width]);

  let past = Object.fromEntries(
    Array.from({ length: LAYERS }, (_, i) => i).flatMap((i) =>
      ["key", "value"].map((kind) => [`past_key_values.${i}.${kind}`, new ort.Tensor("float16", new Uint16Array(0), [2, HEADS, 0, HEAD_DIM])]),
    ),
  );
  const said = new Set();
  const speech = [];
  try {
    for (let i = 0; i < MAX_TOKENS; i++) {
      const output = await language.run({ inputs_embeds: inputs, attention_mask: ints(new Array(2 * length).fill(1), [2, length]), ...past });
      const old = past;
      past = Object.fromEntries(Object.entries(output).flatMap(([name, value]) => (name.startsWith("present.") ? [[name.replace("present", "past_key_values"), value]] : [])));
      for (const tensor of Object.values(old)) tensor.dispose();

      const { data, dims } = output.logits;
      const steps = dims[1] * dims[2];
      const free = data.subarray(2 * steps - dims[2]);
      const guided = Float32Array.from(data.subarray(steps - dims[2], steps), (value, id) => value + GUIDANCE * (value - free[id]));
      const next = pick(guided, said);
      if (next === STOP_SPEECH) break;
      said.add(next);
      speech.push(next);
      const { inputs_embeds } = await embed.run({ input_ids: ints([next], [1, 1]), position_ids: ints([i + 1], [1, 1]), exaggeration });
      inputs = new ort.Tensor("float32", Float32Array.from([...inputs_embeds.data, ...inputs_embeds.data]), [2, 1, width]);
      length++;
    }
  } finally {
    for (const tensor of Object.values(past)) tensor.dispose();
  }
  if (speech.length === 0) throw new Error("A voz não gerou fala.");

  const tokens = [...voice.audio_tokens.data, ...speech, SILENCE, SILENCE, SILENCE];
  const { waveform } = await decoder.run({
    speech_tokens: ints(tokens, [1, tokens.length]),
    speaker_embeddings: voice.speaker_embeddings,
    speaker_features: voice.speaker_features,
  });
  return toWav(waveform.data);
}

send({ ready: true });

let queue = Promise.resolve();
createInterface({ input: process.stdin })
  .on("line", (line) => {
    queue = queue.then(async () => {
      const { id, text } = JSON.parse(line);
      try {
        send({ id, wav: (await speak(text)).toString("base64") });
      } catch (error) {
        send({ id, error: error instanceof Error ? error.message : String(error) });
      }
    });
  })
  .on("close", () => process.exit(0));

/**
 * Reconhecimento de fala deste computador, com a mesma forma do reconhecimento do
 * navegador. O microfone fica aberto aqui; só os trechos com fala vão para o servidor
 * local (/api/stt), e nada é gravado.
 */

// O TypeScript não traz os tipos do reconhecimento de fala; só o que usamos.
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}
export interface RecognitionEvent extends Event {
  readonly results: ArrayLike<RecognitionResult>;
}
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: Event & { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

const SAMPLE_RATE = 16_000;
/** Pedaço de áudio analisado por vez. */
const FRAME_MS = 32;
/** Guardado antes de a fala ser percebida, para não cortar o começo. */
const BEFORE_MS = 320;
/** Som contínuo até valer como fala. */
const START_MS = 96;
/** Silêncio que encerra a frase. */
const SILENCE_MS = 900;
/** Trecho mais longo aceito; depois dele, a frase é encerrada. */
const MAX_MS = 25_000;
/** Ninguém falou: desiste. */
const WAIT_MS = 8000;
/** De quanto em quanto áudio novo o texto parcial é atualizado. */
const PARTIAL_MS = 1000;
/** Volume mínimo de fala e de quantas vezes ela passa do ruído de fundo. */
const MIN_VOLUME = 0.008;
const OVER_NOISE = 3;

/** Roda na linha de áudio: junta as amostras em pedaços e os entrega. */
const CAPTURE = `
registerProcessor("captura", class extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.frame = new Float32Array(processorOptions.size);
    this.at = 0;
  }
  process([[channel]]) {
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      this.frame[this.at++] = channel[i];
      if (this.at < this.frame.length) continue;
      const full = this.frame;
      this.frame = new Float32Array(full.length); // enviado, o pedaço fica sem tamanho
      this.port.postMessage(full, [full.buffer]);
      this.at = 0;
    }
    return true;
  }
});`;

const MICROPHONE_ERRORS: Record<string, string> = { NotAllowedError: "not-allowed", SecurityError: "not-allowed", NotFoundError: "audio-capture" };

const rms = (frame: Float32Array) => Math.sqrt(frame.reduce((sum, s) => sum + s * s, 0) / frame.length);

/** O navegador dá acesso ao microfone? */
export const canRecord = () => typeof AudioWorkletNode !== "undefined" && navigator.mediaDevices?.getUserMedia !== undefined;

async function transcribe(frames: Float32Array[], rate: number, signal: AbortSignal, partial = false) {
  const audio = new Int16Array(frames.reduce((sum, f) => sum + f.length, 0));
  let at = 0;
  for (const frame of frames) for (const s of frame) audio[at++] = Math.max(-1, Math.min(1, s)) * 32767;
  const response = await fetch("/api/stt", { method: "POST", body: audio, headers: { "x-sample-rate": String(rate), ...(partial && { "x-partial": "1" }) }, signal });
  if (!response.ok) throw new Error(await response.text());
  return ((await response.json()) as { text: string }).text;
}

/** Deixa o modelo carregado, para a primeira frase não esperar. */
const warm = () => void fetch("/api/stt", { method: "POST" }).catch(() => {});

export class LocalRecognition implements Recognition {
  lang = "pt-BR";
  continuous = false;
  interimResults = false;
  onresult: Recognition["onresult"] = null;
  onerror: Recognition["onerror"] = null;
  onend: Recognition["onend"] = null;

  private readonly closing = new AbortController();
  private results: RecognitionResult[] = [];
  private rate = SAMPLE_RATE;
  /** Áudio recente, antes de haver fala. */
  private before: Float32Array[] = [];
  /** Áudio da frase em andamento; null enquanto ninguém fala. */
  private phrase: Float32Array[] | null = null;
  private noise = MIN_VOLUME / OVER_NOISE;
  private loud = 0;
  private quiet = 0;
  private waited = 0;
  private partialAt = 0;
  private partial = false;
  /** Encadeia as frases, para os textos chegarem na ordem. */
  private queue: Promise<unknown> = Promise.resolve();

  start() {
    warm();
    void this.open().catch((error) => this.fail(MICROPHONE_ERRORS[(error as Error).name] ?? "audio-capture"));
  }

  abort() {
    this.closing.abort();
  }

  private async open() {
    const { signal } = this.closing;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    let ctx: AudioContext | null = null;
    const close = () => {
      for (const track of stream.getTracks()) track.stop();
      void ctx?.close();
    };
    if (signal.aborted) return close();
    signal.addEventListener("abort", close, { once: true });

    let source: MediaStreamAudioSourceNode;
    try {
      ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
      source = ctx.createMediaStreamSource(stream);
    } catch {
      // O Firefox não converte a taxa do microfone: o servidor converte.
      void ctx?.close();
      ctx = new AudioContext();
      source = ctx.createMediaStreamSource(stream);
    }
    this.rate = ctx.sampleRate;

    const url = URL.createObjectURL(new Blob([CAPTURE], { type: "text/javascript" }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    if (signal.aborted) return;

    const node = new AudioWorkletNode(ctx, "captura", { channelCount: 1, channelCountMode: "explicit", processorOptions: { size: Math.round((this.rate * FRAME_MS) / 1000) } });
    node.port.onmessage = (event) => {
      if (!signal.aborted) this.hear(event.data as Float32Array);
    };
    // Sem saída, o navegador não roda o nó.
    source.connect(node).connect(new GainNode(ctx, { gain: 0 })).connect(ctx.destination);

    // Desconectar o microfone encerra a escuta.
    stream.getTracks()[0].addEventListener("ended", () => this.fail("audio-capture"), { signal });
    // Aberta sem clique, a linha de áudio só anda depois do primeiro.
    const context = ctx;
    const wake = () => void context.resume();
    wake();
    for (const name of ["pointerdown", "keydown"]) window.addEventListener(name, wake, { signal });
  }

  private hear(frame: Float32Array) {
    const volume = rms(frame);
    const threshold = Math.max(MIN_VOLUME, this.noise * OVER_NOISE);

    if (!this.phrase) {
      // O fundo acompanha rápido quando cai e devagar quando sobe.
      this.noise += (volume - this.noise) * (volume < this.noise ? 0.3 : 0.02);
      this.before.push(frame);
      if (this.before.length > (BEFORE_MS + START_MS) / FRAME_MS) this.before.shift();
      this.loud = volume > threshold ? this.loud + FRAME_MS : 0;
      this.waited += FRAME_MS;
      if (this.loud >= START_MS) {
        this.phrase = this.before;
        this.before = [];
        this.quiet = this.partialAt = 0;
      } else if (!this.continuous && this.waited >= WAIT_MS) this.end();
      return;
    }

    this.phrase.push(frame);
    this.quiet = volume < threshold * 0.6 ? this.quiet + FRAME_MS : 0;
    const spoken = this.phrase.length * FRAME_MS;
    if (this.quiet >= SILENCE_MS || spoken >= MAX_MS) {
      // Sem pausa até o limite: é barulho, e passa a contar como fundo.
      if (spoken >= MAX_MS) this.noise = Math.max(this.noise, volume / 2);
      const phrase = this.phrase;
      this.phrase = null;
      this.loud = 0;
      this.finish(phrase);
      return;
    }
    if (this.interimResults && !this.partial && spoken - this.partialAt >= PARTIAL_MS) void this.preview(this.phrase);
  }

  /** Texto do que já foi dito, enquanto a pessoa fala. */
  private async preview(phrase: Float32Array[]) {
    this.partial = true;
    this.partialAt = phrase.length * FRAME_MS;
    try {
      const text = await transcribe(phrase.slice(), this.rate, this.closing.signal, true);
      if (text && this.phrase === phrase) this.emit(text, false);
    } catch {
      // O texto final ainda vem.
    } finally {
      this.partial = false;
    }
  }

  private finish(phrase: Float32Array[]) {
    const { signal } = this.closing;
    if (!this.continuous) this.before = [];
    this.queue = this.queue.then(async () => {
      if (signal.aborted) return;
      try {
        const text = await transcribe(phrase, this.rate, signal);
        if (signal.aborted) return;
        if (text) this.emit(text, true);
        if (!this.continuous) this.end();
      } catch {
        this.fail("local");
      }
    });
    // Uma pergunta só: o microfone não precisa ouvir o resto.
    if (!this.continuous) this.hear = () => {};
  }

  private emit(transcript: string, isFinal: boolean) {
    const result = { isFinal, 0: { transcript } };
    const results = this.continuous ? [...this.results, result] : [result];
    // Escutando o dia todo, só as últimas frases interessam.
    if (isFinal) this.results = results.slice(-3);
    this.onresult?.(Object.assign(new Event("result"), { results }));
  }

  private fail(error: string) {
    if (this.closing.signal.aborted) return;
    this.onerror?.(Object.assign(new Event("error"), { error }));
    this.end();
  }

  private end() {
    if (this.closing.signal.aborted) return;
    this.closing.abort();
    this.onend?.();
  }
}

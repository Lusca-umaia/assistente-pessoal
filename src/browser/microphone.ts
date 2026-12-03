/** Microfone em pedaços de áudio cru, para a escuta deste computador e a conversa ao vivo. */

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

/** Erro do navegador ao abrir o microfone, no vocabulário do reconhecimento de fala. */
export const MICROPHONE_ERRORS: Record<string, string> = { NotAllowedError: "not-allowed", SecurityError: "not-allowed", NotFoundError: "audio-capture" };

/** O navegador dá acesso ao microfone? */
export const canRecord = () => typeof AudioWorkletNode !== "undefined" && navigator.mediaDevices?.getUserMedia !== undefined;

interface Options {
  /** Taxa pedida; o Firefox não converte e usa a do microfone. */
  rate: number;
  frameMs: number;
  onFrame: (frame: Float32Array) => void;
  /** Desconectaram o microfone. */
  onEnded: () => void;
  /** Abortar fecha o microfone. */
  signal: AbortSignal;
}

/** Abre o microfone, com cancelamento de eco, e devolve a taxa real do áudio. */
export async function openMicrophone({ rate, frameMs, onFrame, onEnded, signal }: Options): Promise<number> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  let ctx: AudioContext | null = null;
  const close = () => {
    for (const track of stream.getTracks()) track.stop();
    void ctx?.close();
  };
  if (signal.aborted) {
    close();
    return rate;
  }
  signal.addEventListener("abort", close, { once: true });

  let source: MediaStreamAudioSourceNode;
  try {
    ctx = new AudioContext({ sampleRate: rate });
    source = ctx.createMediaStreamSource(stream);
  } catch {
    // O Firefox não converte a taxa do microfone: quem recebe converte.
    void ctx?.close();
    ctx = new AudioContext();
    source = ctx.createMediaStreamSource(stream);
  }

  const url = URL.createObjectURL(new Blob([CAPTURE], { type: "text/javascript" }));
  try {
    await ctx.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  if (signal.aborted) return ctx.sampleRate;

  const node = new AudioWorkletNode(ctx, "captura", { channelCount: 1, channelCountMode: "explicit", processorOptions: { size: Math.round((ctx.sampleRate * frameMs) / 1000) } });
  node.port.onmessage = (event) => {
    if (!signal.aborted) onFrame(event.data as Float32Array);
  };
  // Sem saída, o navegador não roda o nó.
  source.connect(node).connect(new GainNode(ctx, { gain: 0 })).connect(ctx.destination);

  stream.getTracks()[0].addEventListener("ended", onEnded, { signal });
  // Aberta sem clique, a linha de áudio só anda depois do primeiro.
  const context = ctx;
  const wake = () => void context.resume();
  wake();
  for (const name of ["pointerdown", "keydown"]) window.addEventListener(name, wake, { signal });
  return ctx.sampleRate;
}

/** Amostras de -1 a 1 em 16 bits. */
export function toPcm16(frames: Float32Array[]) {
  const audio = new Int16Array(frames.reduce((sum, f) => sum + f.length, 0));
  let at = 0;
  for (const frame of frames) for (const s of frame) audio[at++] = Math.max(-1, Math.min(1, s)) * 32767;
  return audio;
}

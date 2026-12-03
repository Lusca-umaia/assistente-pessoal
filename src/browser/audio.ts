/** Áudio do Jarvis: tratamento da voz, medidor de nível e sons de interface, tudo sintetizado na hora. */

/**
 * Cadeia que dá o timbre de "IA" à voz local: corta graves, realça presença,
 * um chorus bem leve e um eco metálico curto. Só vale para áudio de verdade
 * (Piper); a voz do navegador não passa pela Web Audio.
 */
function createVoiceFx(ctx: AudioContext) {
  const input = ctx.createGain();
  const output = ctx.createGain();
  output.gain.value = 0.95;

  const highpass = new BiquadFilterNode(ctx, { type: "highpass", frequency: 120 });
  const presence = new BiquadFilterNode(ctx, { type: "peaking", frequency: 3200, Q: 0.8, gain: 4 });
  const air = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 7000, gain: -3 });
  const compressor = new DynamicsCompressorNode(ctx, { threshold: -20, ratio: 3, attack: 0.005, release: 0.15 });
  input.connect(highpass).connect(presence).connect(air).connect(compressor);
  compressor.connect(output);

  // Chorus: atraso curto modulado por um LFO lento.
  const chorus = new DelayNode(ctx, { maxDelayTime: 0.05, delayTime: 0.014 });
  const lfo = new OscillatorNode(ctx, { frequency: 0.3 });
  lfo.connect(new GainNode(ctx, { gain: 0.0018 })).connect(chorus.delayTime);
  lfo.start();
  compressor.connect(chorus).connect(new GainNode(ctx, { gain: 0.32 })).connect(output);

  // Eco metálico curto, com realimentação filtrada.
  const echo = new DelayNode(ctx, { maxDelayTime: 0.2, delayTime: 0.038 });
  const tone = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 2400, Q: 1.2 });
  compressor.connect(echo).connect(tone);
  tone.connect(new GainNode(ctx, { gain: 0.28 })).connect(echo);
  tone.connect(new GainNode(ctx, { gain: 0.16 })).connect(output);

  return { input, output };
}

/** Acabamento de estúdio: tira o abafado, firma o volume e dá um pouco de ambiente. */
function createVoiceStudio(ctx: AudioContext) {
  const input = new BiquadFilterNode(ctx, { type: "highpass", frequency: 75 });
  const output = ctx.createGain();
  const body = new BiquadFilterNode(ctx, { type: "peaking", frequency: 320, Q: 0.9, gain: -2.5 });
  const presence = new BiquadFilterNode(ctx, { type: "peaking", frequency: 3400, Q: 0.8, gain: 2.5 });
  const air = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 8000, gain: 2.5 });
  const compressor = new DynamicsCompressorNode(ctx, { threshold: -24, ratio: 3, attack: 0.005, release: 0.15, knee: 8 });
  input.connect(body).connect(presence).connect(air).connect(compressor).connect(output);

  const response = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 0.35), ctx.sampleRate);
  for (let side = 0; side < response.numberOfChannels; side++) {
    const channel = response.getChannelData(side);
    for (let i = 0; i < channel.length; i++) channel[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.06));
  }
  compressor.connect(new ConvolverNode(ctx, { buffer: response })).connect(new GainNode(ctx, { gain: 0.1 })).connect(output);

  return { input, output };
}

/** Tratamento do som nas vozes deste computador. */
export const VOICE_FX = { "0": "Nenhum", "2": "Estúdio", "1": "Metálico" } as const;
export type VoiceFx = keyof typeof VOICE_FX;
export const FX_KEY = "jarvis:efeito";
export const DEFAULT_FX: VoiceFx = "1";
export const isVoiceFx = (value: string): value is VoiceFx => Object.hasOwn(VOICE_FX, value);

export type SoundName = "reveal" | "detail" | "listen" | "sent" | "done";

/** Escala pentatônica: qualquer sequência de seções soa afinada. */
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];

export class JarvisAudio {
  readonly ctx = new AudioContext();
  /** Entrada da voz, por tratamento. */
  private readonly voices: Record<VoiceFx, AudioNode>;
  private readonly sfx: GainNode;
  private readonly analyser: AnalyserNode;
  private readonly samples: Uint8Array<ArrayBuffer>;

  constructor() {
    const { ctx } = this;
    this.analyser = new AnalyserNode(ctx, { fftSize: 512, smoothingTimeConstant: 0.6 });
    this.samples = new Uint8Array(this.analyser.fftSize);
    this.analyser.connect(ctx.destination);

    const metal = createVoiceFx(ctx);
    const studio = createVoiceStudio(ctx);
    const plain = new GainNode(ctx);
    for (const output of [metal.output, studio.output, plain]) output.connect(this.analyser);
    this.voices = { "0": plain, "1": metal.input, "2": studio.input };

    this.sfx = new GainNode(ctx, { gain: 0.5 });
    this.sfx.connect(ctx.destination);
  }

  voice(fx: string) {
    return this.voices[isVoiceFx(fx) ? fx : DEFAULT_FX];
  }

  /** Volume atual da voz, de 0 a 1. */
  level() {
    this.analyser.getByteTimeDomainData(this.samples);
    let sum = 0;
    for (const s of this.samples) sum += ((s - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(sum / this.samples.length) * 4.5);
  }

  play(name: SoundName, index = 0) {
    const t = this.ctx.currentTime + 0.01;
    const note = SCALE[index % SCALE.length];
    switch (name) {
      case "reveal": // sopro que sobe, batida grave e dois sinos
        this.whoosh(t, 0.5, 0.3);
        this.tone(t, 70, 46, 0.35, 0.3);
        this.tone(t + 0.22, note, note, 0.9, 0.14);
        this.tone(t + 0.3, note * 1.5, note * 1.5, 0.8, 0.07);
        break;
      case "detail": // um item a mais dentro da seção
        this.whoosh(t, 0.22, 0.12);
        this.tone(t + 0.05, note, note, 0.4, 0.08);
        break;
      case "listen":
        this.tone(t, 660, 990, 0.14, 0.12);
        break;
      case "sent":
        this.tone(t, 990, 660, 0.14, 0.1);
        break;
      case "done":
        [0, 2, 4].forEach((n, i) => this.tone(t + i * 0.11, SCALE[n], SCALE[n], 0.9, 0.09));
        break;
    }
  }

  /** Nota com ataque rápido e queda suave. */
  private tone(at: number, from: number, to: number, duration: number, volume: number) {
    const osc = new OscillatorNode(this.ctx, { type: "sine", frequency: from });
    osc.frequency.exponentialRampToValueAtTime(to, at + duration * 0.6);
    const gain = new GainNode(this.ctx, { gain: 0 });
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain).connect(this.sfx);
    osc.start(at);
    osc.stop(at + duration + 0.05);
  }

  /** Ruído filtrado que varre para cima. */
  private whoosh(at: number, duration: number, volume: number) {
    const { ctx } = this;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;

    const noise = new AudioBufferSourceNode(ctx, { buffer });
    const band = new BiquadFilterNode(ctx, { type: "bandpass", frequency: 300, Q: 1.4 });
    band.frequency.setValueAtTime(300, at);
    band.frequency.exponentialRampToValueAtTime(4200, at + duration);
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + duration * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    noise.connect(band).connect(gain).connect(this.sfx);
    noise.start(at);
  }
}

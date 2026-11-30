/**
 * Cadeia de áudio que dá o timbre de "IA" à voz local: corta graves,
 * realça presença, um chorus bem leve e um eco metálico curto.
 * Só funciona com áudio de verdade (Piper); a voz do navegador não passa pela Web Audio.
 */
export function createJarvisFx(ctx: AudioContext) {
  const input = ctx.createGain();
  const output = ctx.createGain();
  output.gain.value = 0.95;

  const highpass = ctx.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 120;

  const presence = ctx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 3200;
  presence.Q.value = 0.8;
  presence.gain.value = 4;

  const air = ctx.createBiquadFilter();
  air.type = "highshelf";
  air.frequency.value = 7000;
  air.gain.value = -3;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -20;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.15;

  input.connect(highpass).connect(presence).connect(air).connect(compressor);

  // Seco
  compressor.connect(output);

  // Chorus: atraso curto modulado por um LFO lento
  const chorusDelay = ctx.createDelay(0.05);
  chorusDelay.delayTime.value = 0.014;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.3;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0.0018;
  lfo.connect(lfoDepth).connect(chorusDelay.delayTime);
  lfo.start();
  const chorusWet = ctx.createGain();
  chorusWet.gain.value = 0.32;
  compressor.connect(chorusDelay).connect(chorusWet).connect(output);

  // Eco metálico curto, com realimentação filtrada
  const echo = ctx.createDelay(0.2);
  echo.delayTime.value = 0.038;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.28;
  const echoTone = ctx.createBiquadFilter();
  echoTone.type = "bandpass";
  echoTone.frequency.value = 2400;
  echoTone.Q.value = 1.2;
  const echoWet = ctx.createGain();
  echoWet.gain.value = 0.16;
  compressor.connect(echo);
  echo.connect(echoTone).connect(feedback).connect(echo);
  echoTone.connect(echoWet).connect(output);

  return { input, output };
}

/** Bipe curto de "sistema ativo" antes de falar. */
export function playChirp(ctx: AudioContext, destination: AudioNode) {
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(880, t);
  osc.frequency.exponentialRampToValueAtTime(1760, t + 0.12);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.08, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  osc.connect(gain).connect(destination);
  osc.start(t);
  osc.stop(t + 0.25);
  return new Promise<void>((resolve) => setTimeout(resolve, 260));
}

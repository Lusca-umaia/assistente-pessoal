/** Vozes em português do Brasil do catálogo oficial do Piper (gravações publicadas para uso livre). */
interface CatalogVoice {
  id: string;
  name: string;
  description: string;
  sizeMb: number;
  license: string;
}

export const VOICES: CatalogVoice[] = [
  { id: "pt_BR-faber-medium", name: "Faber", description: "Qualidade média, 22 kHz", sizeMb: 63, license: "CC0" },
  { id: "pt_BR-cadu-medium", name: "Cadu", description: "Qualidade média, 22 kHz", sizeMb: 63, license: "CC0" },
  { id: "pt_BR-jeff-medium", name: "Jeff", description: "Qualidade média, 22 kHz", sizeMb: 63, license: "CC0" },
  { id: "pt_BR-edresson-low", name: "Edresson", description: "Qualidade baixa, 16 kHz", sizeMb: 63, license: "CC BY 4.0" },
];

/** Quanto de cada voz gravada entra na mistura. */
type Blend = Partial<Record<"alex" | "santa" | "dora" | "george", number>>;

interface KokoroVoice extends CatalogVoice {
  /** O timbre e o ritmo podem vir de vozes diferentes. */
  mix: { timbre: Blend; rhythm: Blend };
}

const kokoro = (id: string, name: string, description: string, timbre: Blend, rhythm = timbre): KokoroVoice => ({
  id: `kokoro-${id}`,
  name,
  description,
  sizeMb: 500,
  license: "Apache 2.0",
  mix: { timbre, rhythm },
});

/** Vozes do Kokoro: saem todas do mesmo modelo e são baixadas juntas. */
export const KOKORO: KokoroVoice[] = [
  kokoro("alex", "Alex", "Masculina", { alex: 1 }),
  kokoro("alex-santa", "Alex com Santa", "Masculina, mistura de duas", { alex: 0.5, santa: 0.5 }),
  kokoro("dora", "Dora", "Feminina", { dora: 1 }),
  kokoro("alex-george", "Alex britânico", "Masculina, com metade do timbre de um narrador britânico", { alex: 0.5, george: 0.5 }, { alex: 1 }),
  kokoro("george", "George", "Timbre de narrador britânico, ritmo brasileiro", { george: 1 }, { alex: 1 }),
];

/** Nome do conjunto, para baixar. */
export const KOKORO_SET = "kokoro";

export const isKokoro = (id: string | null) => KOKORO.some((v) => v.id === id);

export const voiceName = (id: string) => [...KOKORO, ...VOICES, ADVANCED].find((v) => v.id === id)?.name ?? id;

/** Formato dos nomes do Piper; também impede caminhos de arquivo no lugar do nome. */
export const isVoiceId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z]{2,3}_[A-Z]{2}-[A-Za-z0-9_]+-(x_low|low|medium|high)$/.test(value);

/** A voz avançada: roda na placa de vídeo e não cabe junto com o modelo de IA deste computador. */
export const ADVANCED_VOICE = "chatterbox";
export const ADVANCED: CatalogVoice = { id: ADVANCED_VOICE, name: "Chatterbox", description: "Mais natural, na placa de vídeo", sizeMb: 1600, license: "MIT" };

export const needsGpu = (id: string | null) => id === ADVANCED_VOICE;

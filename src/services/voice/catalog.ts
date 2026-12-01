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

export const voiceName = (id: string) => (needsGpu(id) ? "Chatterbox" : (VOICES.find((v) => v.id === id)?.name ?? id));

/** Formato dos nomes do Piper; também impede caminhos de arquivo no lugar do nome. */
export const isVoiceId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z]{2,3}_[A-Z]{2}-[A-Za-z0-9_]+-(x_low|low|medium|high)$/.test(value);

/** A voz avançada: roda na placa de vídeo e não cabe junto com o modelo de IA deste computador. */
export const ADVANCED_VOICE = "chatterbox";
export const ADVANCED: CatalogVoice = { id: ADVANCED_VOICE, name: "Chatterbox", description: "Mais natural, na placa de vídeo", sizeMb: 1600, license: "MIT" };

export const needsGpu = (id: string | null) => id === ADVANCED_VOICE;

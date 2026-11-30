import { z } from "zod";
import { prisma } from "@/lib/prisma";

/** Integrações ligadas e desligadas por botão na tela Integrações. */
export const INTEGRATION_KEYS = [
  "notion",
  "agenda",
  "drive",
  "gmail",
  "ia",
  "voz",
  "clima",
  "cotacoes",
  "noticias",
  "busca",
] as const;
export type IntegrationKey = (typeof INTEGRATION_KEYS)[number];

export const isIntegrationKey = (value: unknown): value is IntegrationKey =>
  INTEGRATION_KEYS.includes(value as IntegrationKey);

/** O Gmail é opcional e começa desligado; as outras funcionam até alguém desligar. */
const DEFAULT_ON = (key: IntegrationKey) => key !== "gmail";

const weatherConfig = z.object({ city: z.string().min(1) }).partial();
const aiConfig = z.object({ treatment: z.enum(["nome", "senhor", "senhora"]) }).partial();
const voiceConfig = z.object({ voice: z.string().min(1) }).partial();

/** Como o Jarvis chama a pessoa. */
export type Treatment = "nome" | "senhor" | "senhora";

export const isTreatment = (value: unknown): value is Treatment => value === "nome" || value === "senhor" || value === "senhora";

export interface IntegrationSettings {
  enabled: Record<IntegrationKey, boolean>;
  /** Cidade escolhida na tela; null usa a do .env. */
  city: string | null;
  /** Voz local escolhida na tela; null usa a do .env. */
  voice: string | null;
  treatment: Treatment;
}

export async function getSettings(userId: number): Promise<IntegrationSettings> {
  const rows = await prisma.integrationSetting.findMany({ where: { userId } });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const enabled = Object.fromEntries(
    INTEGRATION_KEYS.map((key) => [key, byKey.get(key)?.enabled ?? DEFAULT_ON(key)]),
  ) as Record<IntegrationKey, boolean>;

  const weather = weatherConfig.safeParse(byKey.get("clima")?.config ?? {});
  const ai = aiConfig.safeParse(byKey.get("ia")?.config ?? {});
  const voice = voiceConfig.safeParse(byKey.get("voz")?.config ?? {});
  return {
    enabled,
    city: (weather.success && weather.data.city) || null,
    voice: (voice.success && voice.data.voice) || null,
    treatment: (ai.success && ai.data.treatment) || "nome",
  };
}

export async function isEnabled(userId: number, key: IntegrationKey) {
  const row = await prisma.integrationSetting.findUnique({ where: { userId_key: { userId, key } } });
  return row?.enabled ?? DEFAULT_ON(key);
}

export async function setEnabled(userId: number, key: IntegrationKey, enabled: boolean) {
  await prisma.integrationSetting.upsert({
    where: { userId_key: { userId, key } },
    create: { userId, key, enabled },
    update: { enabled },
  });
}

export async function setCity(userId: number, city: string) {
  const config = { city };
  await prisma.integrationSetting.upsert({
    where: { userId_key: { userId, key: "clima" } },
    create: { userId, key: "clima", enabled: true, config },
    update: { enabled: true, config },
  });
}

export async function setVoice(userId: number, voice: string) {
  const config = { voice };
  await prisma.integrationSetting.upsert({
    where: { userId_key: { userId, key: "voz" } },
    create: { userId, key: "voz", enabled: true, config },
    update: { config },
  });
}

/** Não liga nem desliga a IA: só muda o tratamento. */
export async function setTreatment(userId: number, treatment: Treatment) {
  const config = { treatment };
  await prisma.integrationSetting.upsert({
    where: { userId_key: { userId, key: "ia" } },
    create: { userId, key: "ia", enabled: DEFAULT_ON("ia"), config },
    update: { config },
  });
}

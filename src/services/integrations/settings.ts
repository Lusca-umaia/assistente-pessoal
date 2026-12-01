import { z } from "zod";
import { prisma } from "@/lib/prisma";

/** Integrações ligadas e desligadas por botão na tela Integrações. */
export const INTEGRATION_KEYS = [
  "agenda",
  "drive",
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

/** Todas começam ligadas e funcionam até alguém desligar. */
const DEFAULT_ON = true;

const weatherConfig = z.object({ city: z.string().min(1) }).partial();
/** Como o Jarvis chama a pessoa. Os mistos alternam entre o nome e o tratamento. */
const TREATMENTS = ["nome", "senhor", "senhora", "nome_e_senhor", "nome_e_senhora"] as const;
export type Treatment = (typeof TREATMENTS)[number];

export const isTreatment = (value: unknown): value is Treatment => TREATMENTS.includes(value as Treatment);

const aiConfig = z.object({ treatment: z.enum(TREATMENTS) }).partial();
const voiceConfig = z.object({ voice: z.string().min(1) }).partial();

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
    INTEGRATION_KEYS.map((key) => [key, byKey.get(key)?.enabled ?? DEFAULT_ON]),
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
  return row?.enabled ?? DEFAULT_ON;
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

/** Como o Jarvis chama a pessoa (guardado junto da IA, sem ligá-la nem desligá-la). */
export async function setTreatment(userId: number, treatment: Treatment) {
  const key = { userId_key: { userId, key: "ia" } };
  const row = await prisma.integrationSetting.findUnique({ where: key });
  const current = aiConfig.safeParse(row?.config ?? {});
  const config = { ...(current.success ? current.data : {}), treatment };
  await prisma.integrationSetting.upsert({
    where: key,
    create: { userId, key: "ia", enabled: DEFAULT_ON, config },
    update: { config },
  });
}

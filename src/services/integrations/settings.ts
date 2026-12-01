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
/** Como o Jarvis chama a pessoa. Os mistos alternam entre o nome e o tratamento. */
const TREATMENTS = ["nome", "senhor", "senhora", "nome_e_senhor", "nome_e_senhora"] as const;
export type Treatment = (typeof TREATMENTS)[number];

export const isTreatment = (value: unknown): value is Treatment => TREATMENTS.includes(value as Treatment);

const aiConfig = z
  .object({
    treatment: z.enum(TREATMENTS),
    provider: z.enum(["local", "gemini"]),
    geminiModel: z.string().min(1),
    allowPrivate: z.boolean(),
    fallback: z.boolean(),
    planner: z.enum(["gemini", "local"]),
    planLimit: z.number().int().min(1).max(100),
  })
  .partial();

/** Qual IA o Jarvis usa. */
export interface AiSettings {
  provider: "local" | "gemini";
  geminiModel: string | null;
  /** O Gemini pode ler e-mails e transcrições de reunião. */
  allowPrivate: boolean;
  /** Se o Gemini falhar, o modelo deste computador assume. */
  fallback: boolean;
  /** Quem interpreta pedidos livres sobre tarefas. */
  planner: "gemini" | "local";
  /** Pedidos desses ao Gemini por dia; depois, o modelo deste computador. */
  planLimit: number;
}
const voiceConfig = z.object({ voice: z.string().min(1) }).partial();

export interface IntegrationSettings {
  enabled: Record<IntegrationKey, boolean>;
  /** Cidade escolhida na tela; null usa a do .env. */
  city: string | null;
  /** Voz local escolhida na tela; null usa a do .env. */
  voice: string | null;
  treatment: Treatment;
  ai: AiSettings;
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
    ai: {
      provider: (ai.success && ai.data.provider) || "local",
      geminiModel: (ai.success && ai.data.geminiModel) || null,
      allowPrivate: (ai.success && ai.data.allowPrivate) || false,
      fallback: !ai.success || (ai.data.fallback ?? true),
      planner: (ai.success && ai.data.planner) || "gemini",
      planLimit: (ai.success && ai.data.planLimit) || 10,
    },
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

/** Muda só o que foi informado, sem ligar nem desligar a IA. */
export async function updateAi(userId: number, change: z.infer<typeof aiConfig>) {
  const key = { userId_key: { userId, key: "ia" } };
  const row = await prisma.integrationSetting.findUnique({ where: key });
  const current = aiConfig.safeParse(row?.config ?? {});
  const config = { ...(current.success ? current.data : {}), ...change };
  await prisma.integrationSetting.upsert({
    where: key,
    create: { userId, key: "ia", enabled: DEFAULT_ON("ia"), config },
    update: { config },
  });
}

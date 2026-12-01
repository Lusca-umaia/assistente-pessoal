import { today as getToday } from "@/lib/date";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/services/integrations/settings";
import { COMPACT, LARGE, type ModelProfile } from "./profile";

/** Para que a IA vai ser usada. E-mails e reuniões são conteúdo particular. */
export type AiTask = "conversa" | "apresentacao" | "tarefas" | "emails" | "reunioes";

const PRIVATE: ReadonlySet<AiTask> = new Set(["emails", "reunioes"]);

export interface Model {
  provider: "local" | "gemini";
  name: string;
  profile: ModelProfile;
  apiKey: string | null;
  /** Pode receber e-mails e transcrições de reunião. */
  seesPrivate: boolean;
  /** Assume quando este falha. */
  fallback: Model | null;
}

export const LOCAL: Model = {
  provider: "local",
  name: env.ai.model,
  profile: COMPACT,
  apiKey: null,
  seesPrivate: true,
  fallback: null,
};

/** Chave salva na tela Integrações ou, sem ela, a do .env. */
export async function getGeminiKey(userId: number) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { geminiApiKey: true } });
  if (user?.geminiApiKey) return { key: user.geminiApiKey, source: "app" as const };
  return env.gemini.key ? { key: env.gemini.key, source: "env" as const } : null;
}

/** O modelo escolhido na tela Integrações para esta tarefa. */
export async function getModel(userId: number, task: AiTask): Promise<Model> {
  const { ai } = await getSettings(userId);
  if (ai.provider !== "gemini" || !ai.geminiModel) return LOCAL;
  if (PRIVATE.has(task) && !ai.allowPrivate) return LOCAL;

  // Planejar tarefas tem escolha e limite próprios.
  if (task === "tarefas") {
    if (ai.planner === "local") return LOCAL;
    const used = await prisma.aiUsage.findUnique({ where: { userId_date_kind: { userId, date: getToday(), kind: "planejar" } } });
    if ((used?.count ?? 0) >= ai.planLimit) return LOCAL;
  }

  const saved = await getGeminiKey(userId);
  if (!saved) return LOCAL;
  return {
    provider: "gemini",
    name: ai.geminiModel,
    profile: LARGE,
    apiKey: saved.key,
    seesPrivate: ai.allowPrivate,
    fallback: ai.fallback ? LOCAL : null,
  };
}

"use server";

import { revalidatePath } from "next/cache";
import { forget } from "@/lib/memo";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { type GeminiModel, listGeminiModels, testGemini } from "@/services/ai/gemini";
import { getGeminiKey } from "@/services/ai/model";
import { updateAi } from "@/services/integrations/settings";
import { geminiCheckKey } from "@/services/integrations/status";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const fail = (error: unknown): { ok: false; error: string } => ({
  ok: false,
  error: error instanceof Error ? error.message : "Não foi possível falar com o Gemini.",
});

/** Chave digitada ou, se vazia, a já disponível. */
async function resolveKey(userId: number, typed: string) {
  const key = typed.trim();
  if (key) {
    if (!/^[\w.-]{20,200}$/.test(key)) throw new Error("Isso não parece uma chave do Gemini. Copie de novo do Google AI Studio.");
    return key;
  }
  const saved = await getGeminiKey(userId);
  if (!saved) throw new Error("Cole a chave do Gemini.");
  return saved.key;
}

/** Modelos que a chave enxerga. */
export async function listGeminiModelsAction(typedKey: string): Promise<Result<GeminiModel[]>> {
  const user = await requireUser();
  try {
    const models = await listGeminiModels(await resolveKey(user.id, String(typedKey)));
    return models.length > 0 ? { ok: true, data: models } : { ok: false, error: "Esta chave não tem acesso a nenhum modelo de texto." };
  } catch (error) {
    return fail(error);
  }
}

/** Testa a chave com o modelo, salva e passa a usar o Gemini. */
export async function saveGeminiAction(input: {
  key: string;
  model: string;
  allowPrivate: boolean;
  fallback: boolean;
  planner: "gemini" | "local";
  planLimit: number;
}): Promise<Result<string>> {
  const user = await requireUser();
  try {
    const model = String(input.model);
    if (!/^gemini-[\w.-]{1,60}$/.test(model)) return { ok: false, error: "Escolha um modelo da lista." };
    const key = await resolveKey(user.id, String(input.key));
    await testGemini(key, model);

    if (String(input.key).trim()) await prisma.user.update({ where: { id: user.id }, data: { geminiApiKey: key } });
    await updateAi(user.id, {
      provider: "gemini",
      geminiModel: model,
      allowPrivate: input.allowPrivate === true,
      fallback: input.fallback === true,
      planner: input.planner === "local" ? "local" : "gemini",
      planLimit: Math.min(100, Math.max(1, Math.trunc(Number(input.planLimit)) || 10)),
    });
    forget(geminiCheckKey(user.id));
    revalidatePath("/", "layout");
    return { ok: true, data: model };
  } catch (error) {
    return fail(error);
  }
}

/** Volta para o modelo deste computador, sem apagar a chave. */
export async function chooseLocalAiAction(): Promise<Result<null>> {
  const user = await requireUser();
  try {
    await updateAi(user.id, { provider: "local" });
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (error) {
    return fail(error);
  }
}

/** Apaga a chave salva e volta para o modelo deste computador. */
export async function forgetGeminiKeyAction(): Promise<Result<null>> {
  const user = await requireUser();
  try {
    await updateAi(user.id, { provider: "local" });
    await prisma.user.update({ where: { id: user.id }, data: { geminiApiKey: null } });
    forget(geminiCheckKey(user.id));
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (error) {
    return fail(error);
  }
}

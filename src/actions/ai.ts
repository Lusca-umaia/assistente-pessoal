"use server";

import { revalidatePath } from "next/cache";
import { forgetQuery } from "@/lib/query-client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { type GeminiModel, listGeminiModels, testGemini } from "@/services/ai/gemini";
import { getGeminiKey } from "@/lib/ai/model";
import { getSettings, setVoice, updateAi } from "@/lib/integrations/settings";
import { geminiCheckKey } from "@/lib/integrations/status";
import { stopChatterbox } from "@/lib/voice/chatterbox";
import { resolveVoice, usesGpuVoice } from "@/lib/voice/voices";
import { geminiSettingsSchema, type GeminiSettingsValues } from "@/utils/validations/ai-schema";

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
export async function saveGeminiAction(values: GeminiSettingsValues): Promise<Result<string>> {
  const user = await requireUser();
  const parsed = geminiSettingsSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira os campos." };
  const { model, allowPrivate, fallback, planner, planLimit } = parsed.data;
  try {
    const key = await resolveKey(user.id, parsed.data.key);
    await testGemini(key, model);

    if (parsed.data.key) await prisma.user.update({ where: { id: user.id }, data: { geminiApiKey: key } });
    await updateAi(user.id, { provider: "gemini", geminiModel: model, allowPrivate, fallback, planner, planLimit });
    forgetQuery(geminiCheckKey(user.id));
    revalidatePath("/", "layout");
    return { ok: true, data: model };
  } catch (error) {
    return fail(error);
  }
}

/** A IA deste computador precisa da placa de vídeo de volta: a voz volta a ser a do Piper. */
async function leaveGpuVoice(userId: number) {
  if (!usesGpuVoice((await getSettings(userId)).voice)) return;
  await setVoice(userId, resolveVoice(null) ?? "");
  stopChatterbox();
}

/** Volta para o modelo deste computador, sem apagar a chave. */
export async function chooseLocalAiAction(): Promise<Result<null>> {
  const user = await requireUser();
  try {
    await updateAi(user.id, { provider: "local" });
    await leaveGpuVoice(user.id);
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
    await leaveGpuVoice(user.id);
    await prisma.user.update({ where: { id: user.id }, data: { geminiApiKey: null } });
    forgetQuery(geminiCheckKey(user.id));
    revalidatePath("/", "layout");
    return { ok: true, data: null };
  } catch (error) {
    return fail(error);
  }
}

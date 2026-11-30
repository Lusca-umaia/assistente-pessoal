"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { ensureOllama } from "@/services/ai/ollama";
import { hasScope, isGoogleService } from "@/services/google/auth";
import { getSettings, type IntegrationKey, isIntegrationKey, setCity, setEnabled } from "@/services/integrations/settings";
import { forgetChecks } from "@/services/integrations/status";
import { getNotionConfig } from "@/services/notion/client";
import { syncNotionTasks } from "@/services/notion/sync";
import { locate } from "@/services/world/weather";

export type ConnectResult =
  | { ok: true }
  /** Falta uma etapa: autorizar no Google ou preencher o formulário. */
  | { ok: false; next: "redirect"; url: string }
  | { ok: false; next: "form" }
  | { ok: false; next: "error"; error: string };

function done(userId: number): ConnectResult {
  forgetChecks(userId);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Liga uma integração. `renew` refaz a autorização do Google mesmo que já exista uma. */
export async function connectIntegrationAction(key: IntegrationKey, renew = false): Promise<ConnectResult> {
  const user = await requireUser();
  if (!isIntegrationKey(key)) return { ok: false, next: "error", error: "Integração desconhecida." };

  if (isGoogleService(key)) {
    const authorized = user.googleRefreshToken !== null && hasScope(user.googleScopes, key);
    if (!authorized || renew) return { ok: false, next: "redirect", url: `/api/auth/google?servico=${key}` };
  }

  await setEnabled(user.id, key, true);

  if (key === "notion") {
    // Sem base salva, falta preencher o formulário.
    if (!(await getNotionConfig(user.id))) return { ok: false, next: "form" };
    await syncNotionTasks(user.id, { force: true });
  }
  if (key === "ia" && (await getSettings(user.id)).ai.provider === "local") await ensureOllama();

  return done(user.id);
}

/** Desliga uma integração: o Jarvis para de ler a fonte. */
export async function disconnectIntegrationAction(key: IntegrationKey): Promise<ConnectResult> {
  const user = await requireUser();
  if (!isIntegrationKey(key)) return { ok: false, next: "error", error: "Integração desconhecida." };

  await setEnabled(user.id, key, false);

  // O Notion guarda um token e uma cópia das tarefas: os dois saem daqui.
  if (key === "notion") {
    await prisma.$transaction([
      prisma.notionTask.deleteMany({ where: { userId: user.id } }),
      prisma.user.update({
        where: { id: user.id },
        data: { notionToken: null, notionDatabaseId: null, notionDatabaseTitle: null, notionSyncedAt: null, notionSyncError: null },
      }),
    ]);
  }
  return done(user.id);
}

/** Troca a cidade do clima, conferindo se ela existe. */
export async function setCityAction(city: string): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const user = await requireUser();
  const name = city.trim().slice(0, 80);
  if (!name) return { ok: false, error: "Escreva o nome da cidade." };

  try {
    const place = await locate(name);
    await setCity(user.id, place.name);
    revalidatePath("/", "layout");
    return { ok: true, name: place.name };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Não foi possível procurar a cidade." };
  }
}

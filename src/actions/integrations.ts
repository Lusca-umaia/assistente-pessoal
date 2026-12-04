"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { ensureOllama } from "@/services/ai/ollama";
import { explainGoogleError, getGoogleClient, hasScope, isGoogleService } from "@/services/google/auth";
import { listCalendars } from "@/services/google/calendar";
import { getSettings, type IntegrationKey, isIntegrationKey, setCalendars, setCity, setEnabled } from "@/lib/integrations/settings";
import { forgetQuery } from "@/lib/query-client";
import { today } from "@/utils/date";
import { forgetChecks } from "@/lib/integrations/status";
import { getNotionConfig } from "@/lib/notion/config";
import { syncNotionTasks } from "@/lib/notion/sync";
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

  // O token sai. As tarefas ficam, porque moram aqui; a base é lembrada para, se voltar a
  // mesma, as páginas de lá continuarem ligadas a elas.
  if (key === "notion") {
    await prisma.user.update({
      where: { id: user.id },
      data: { notionToken: null, notionDatabaseTitle: null, notionSyncedAt: null, notionSyncError: null },
    });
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

/** Guarda as agendas do Google que o Jarvis lê, conferindo com as da conta. */
export async function setCalendarsAction(ids: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  try {
    const all = await listCalendars(await getGoogleClient(user.id));
    const chosen = all.filter((c) => ids.includes(c.id)).map(({ id, name, primary }) => ({ id, name, primary }));
    if (chosen.length === 0) return { ok: false, error: "Escolha pelo menos uma agenda." };
    await setCalendars(user.id, chosen);
  } catch (error) {
    return { ok: false, error: explainGoogleError(error, "agenda") };
  }
  // A agenda guardada e a dos próximos dias são lidas de novo, já com a escolha.
  forgetChecks(user.id);
  forgetQuery(["proximos", user.id, today()]);
  revalidatePath("/", "layout");
  return { ok: true };
}

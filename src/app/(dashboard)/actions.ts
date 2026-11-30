"use server";

import { revalidatePath } from "next/cache";
import { day, today } from "@/lib/date";
import { memo } from "@/lib/memo";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import type { UpcomingEvent } from "@/services/focus/closing";
import { getSettings, isTreatment, setTreatment } from "@/services/integrations/settings";
import { listUpcoming, startSync, toSyncRunView } from "@/services/sync/sync";

/** Dispara a atualização em segundo plano e devolve o estado atual. */
export async function startSyncAction(trigger: "manual" | "auto") {
  const user = await requireUser();
  const started = await startSync(user.id, trigger);
  return { started: started !== null, run: await getLatestRunAction() };
}

/** Última execução, usada para acompanhar o progresso. */
export async function getLatestRunAction() {
  const user = await requireUser();
  const run = await prisma.syncRun.findFirst({ where: { userId: user.id }, orderBy: { id: "desc" } });
  return toSyncRunView(run);
}

/** Salva as observações do dia (entram na sugestão da IA). */
export async function saveNoteAction(content: string) {
  const user = await requireUser();
  const date = today();
  const text = content.trim().slice(0, 5000);

  if (!text) {
    await prisma.dailyNote.deleteMany({ where: { userId: user.id, date } });
    return;
  }

  await prisma.dailyNote.upsert({
    where: { userId_date: { userId: user.id, date } },
    create: { userId: user.id, date, content: text },
    update: { content: text },
  });
}

const UPCOMING_DAYS = 6;
const UPCOMING_TTL_MS = 10 * 60_000;

/** Compromissos dos próximos dias. Null quando a agenda está desligada ou não respondeu. */
export async function getUpcomingAction(): Promise<UpcomingEvent[] | null> {
  const user = await requireUser();
  const { enabled } = await getSettings(user.id);
  if (!enabled.agenda || user.googleRefreshToken === null) return null;
  return memo(`proximos:${user.id}:${today()}`, UPCOMING_TTL_MS, () => listUpcoming(user.id, UPCOMING_DAYS));
}

const count = (value: unknown) => Math.min(999, Math.max(0, Math.trunc(Number(value)) || 0));

/** Encerra o dia e guarda por onde o próximo começa. */
export async function closeDayAction(input: { done: number; moved: number; startWith: string | null }) {
  const user = await requireUser();
  const date = today();
  const data = {
    done: count(input.done),
    moved: count(input.moved),
    startWith: input.startWith && /^(notion|meeting)-\d+$/.test(input.startWith) ? input.startWith : null,
  };
  await prisma.dailyClosing.upsert({
    where: { userId_date: { userId: user.id, date } },
    create: { userId: user.id, date, ...data },
    update: data,
  });
  // Fechamentos antigos não servem para mais nada.
  await prisma.dailyClosing.deleteMany({
    where: { userId: user.id, date: { lt: day(date).subtract(90, "day").format("YYYY-MM-DD") } },
  });
  revalidatePath("/");
}

/** Reabre o dia de hoje. */
export async function reopenDayAction() {
  const user = await requireUser();
  await prisma.dailyClosing.deleteMany({ where: { userId: user.id, date: today() } });
  revalidatePath("/");
}

/** Como o Jarvis chama a pessoa: pelo nome, "senhor" ou "senhora". */
export async function setTreatmentAction(treatment: string) {
  const user = await requireUser();
  if (!isTreatment(treatment)) return;
  await setTreatment(user.id, treatment);
  revalidatePath("/");
}

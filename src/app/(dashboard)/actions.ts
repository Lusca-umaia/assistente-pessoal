"use server";

import { revalidatePath } from "next/cache";
import { today } from "@/lib/date";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isTreatment, setTreatment } from "@/services/integrations/settings";
import { startSync, toSyncRunView } from "@/services/sync/sync";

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

/** Como o Jarvis chama a pessoa: pelo nome, "senhor" ou "senhora". */
export async function setTreatmentAction(treatment: string) {
  const user = await requireUser();
  if (!isTreatment(treatment)) return;
  await setTreatment(user.id, treatment);
  revalidatePath("/");
}

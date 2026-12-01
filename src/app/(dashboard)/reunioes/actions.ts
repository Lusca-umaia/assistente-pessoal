"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { processMeeting, startSync } from "@/services/sync/sync";

export type MeetingActionResult = { ok: true; message: string } | { ok: false; message: string };

/**
 * Próximo passo de uma reunião: busca a transcrição no Drive e gera o resumo.
 * Com `redo`, refaz o resumo de uma reunião que já tinha um.
 */
export async function summarizeMeeting(meetingId: number, redo = false): Promise<MeetingActionResult> {
  const user = await requireUser();

  try {
    const { transcripts } = await processMeeting(user.id, meetingId, { forceSummary: redo });
    revalidatePath("/", "layout");

    if (transcripts === 0) {
      return {
        ok: false,
        message: "Nenhuma transcrição no Drive ainda. Confira se a transcrição do Meet estava ligada; ela pode levar alguns minutos para aparecer.",
      };
    }
    return { ok: true, message: redo ? "Resumo refeito." : "Resumo gerado." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "Não foi possível gerar o resumo." };
  }
}

/** Atualiza a agenda recente e processa todas as reuniões de uma vez (em segundo plano). */
export async function refreshAllMeetings(): Promise<MeetingActionResult> {
  const user = await requireUser();
  const runId = await startSync(user.id, "manual");
  return runId === null
    ? { ok: false, message: "Já existe uma atualização em andamento." }
    : { ok: true, message: "Atualizando a agenda e as reuniões. Isso pode levar alguns minutos." };
}

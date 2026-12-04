"use server";

import { revalidatePath } from "next/cache";
import { getModel } from "@/lib/ai/model";
import { isEnabled } from "@/lib/integrations/settings";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { analyzeIfChanged } from "@/lib/sync/meetings";

type Result = { ok: true; message: string } | { ok: false; error: string };

/**
 * Resume agora uma reunião que já tem transcrição, sem esperar a próxima
 * atualização. Com `redo`, refaz o resumo e recria as tarefas dela.
 */
export async function summarizeMeetingAction(meetingId: number, redo = false): Promise<Result> {
  const user = await requireUser();
  const meeting = await prisma.meeting.findFirst({
    where: { id: meetingId, userId: user.id },
    include: { _count: { select: { transcripts: true } } },
  });
  if (!meeting) return { ok: false, error: "Reunião não encontrada." };
  if (meeting._count.transcripts === 0) return { ok: false, error: "Esta reunião ainda não tem transcrição." };
  if (!(await isEnabled(user.id, "ia"))) return { ok: false, error: "A IA está desligada. Ligue em Ajustes, Inteligência." };
  if (!(await getModel(user.id, "reunioes"))) return { ok: false, error: "Nenhum modelo pode ler a reunião agora. Confira a IA em Ajustes." };

  try {
    const changed = await analyzeIfChanged(user, meeting, async (line) => console.log(`[resumo ${meetingId}] ${line}`), { force: redo });
    revalidatePath("/", "layout");
    if (!changed) return { ok: true, message: "O resumo já estava em dia." };
    return { ok: true, message: redo ? "Resumo refeito." : "Resumo pronto." };
  } catch (error) {
    console.warn(`[resumo ${meetingId}]`, error);
    return { ok: false, error: error instanceof Error ? error.message : "Não foi possível resumir a reunião." };
  }
}

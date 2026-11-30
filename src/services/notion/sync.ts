import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { getNotionConfig } from "./client";
import { fetchNotionTasks, type NotionTaskData } from "./tasks";

/** Evita duas sincronizações simultâneas do mesmo usuário. */
const running = new Map<number, Promise<NotionSyncResult>>();

export interface NotionSyncResult {
  ok: boolean;
  skipped?: boolean;
  count?: number;
  error?: string;
}

/**
 * Copia a base do Notion para o banco local.
 * Sem `force`, só sincroniza se a última vez foi há mais de NOTION_SYNC_MINUTES.
 */
export function syncNotionTasks(userId: number, { force = false } = {}): Promise<NotionSyncResult> {
  const current = running.get(userId);
  if (current) return current;

  const job = doSync(userId, force).finally(() => running.delete(userId));
  running.set(userId, job);
  return job;
}

async function doSync(userId: number, force: boolean): Promise<NotionSyncResult> {
  const config = await getNotionConfig(userId);
  if (!config) return { ok: false, skipped: true, error: "Notion não conectado." };

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { notionSyncedAt: true, notionSyncError: true },
  });

  // Depois de um erro, tenta de novo a cada minuto (sem travar toda abertura da página).
  const minutes = user.notionSyncError ? 1 : env.notion.syncMinutes;
  const fresh = user.notionSyncedAt && Date.now() - user.notionSyncedAt.getTime() < minutes * 60_000;
  if (!force && fresh) {
    return user.notionSyncError ? { ok: false, skipped: true, error: user.notionSyncError } : { ok: true, skipped: true };
  }

  try {
    const { tasks } = await fetchNotionTasks(config);
    const now = new Date();
    const stored = await prisma.notionTask.findMany({
      where: { userId },
      select: { notionPageId: true, statusGroup: true, completedAt: true },
    });
    const known = new Map(stored.map((s) => [s.notionPageId, s]));

    /** O Notion não guarda quando a tarefa foi concluída: vale a edição em que ela mudou de status. */
    const completedAt = (t: NotionTaskData) => {
      if (t.statusGroup !== "done") return null;
      const before = known.get(t.notionPageId);
      if (before?.statusGroup === "done") return before.completedAt;
      // Na primeira sincronização não dá para saber o que foi concluído hoje.
      return before || stored.length > 0 ? t.notionEditedAt : null;
    };

    await prisma.$transaction([
      ...tasks.map((t) => {
        const data = { ...t, completedAt: completedAt(t), syncedAt: now };
        return prisma.notionTask.upsert({
          where: { userId_notionPageId: { userId, notionPageId: t.notionPageId } },
          create: { userId, ...data },
          update: data,
        });
      }),
      // O que não veio mais (apagado, arquivado ou concluído há mais de uma semana) sai daqui.
      prisma.notionTask.deleteMany({ where: { userId, notionPageId: { notIn: tasks.map((t) => t.notionPageId) } } }),
      prisma.user.update({ where: { id: userId }, data: { notionSyncedAt: now, notionSyncError: null } }),
    ]);

    return { ok: true, count: tasks.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await prisma.user.update({ where: { id: userId }, data: { notionSyncError: message, notionSyncedAt: new Date() } });
    return { ok: false, error: message };
  }
}

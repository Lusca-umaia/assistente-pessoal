"use server";

import { revalidatePath } from "next/cache";
import { isDateKey } from "@/lib/date";
import { parseNotionId } from "@/lib/notion-id";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { setEnabled } from "@/services/integrations/settings";
import { getNotionConfig, notionFetch } from "@/services/notion/client";
import { syncNotionTasks } from "@/services/notion/sync";
import { describeNotionDatabase, listNotionDatabases } from "@/services/notion/databases";
import { setNotionTaskDate, setNotionTaskDone } from "@/services/notion/tasks";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const fail = (error: unknown): { ok: false; error: string } => ({
  ok: false,
  error: error instanceof Error ? error.message : String(error),
});

/** Token digitado ou, se vazio, o já salvo (para trocar só a base). */
async function resolveToken(userId: number, typed: string) {
  const token = typed.trim();
  if (token) return token;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { notionToken: true } });
  if (!user.notionToken) throw new Error("Cole o token da integração do Notion.");
  return user.notionToken;
}

/** Sincroniza a base do Notion agora (ou só se estiver desatualizada). */
export async function syncNotionAction(force = true) {
  const user = await requireUser();
  const result = await syncNotionTasks(user.id, { force });
  if (!result.skipped) revalidatePath("/", "layout");
  return result;
}

/** Conclui ou reabre uma tarefa no Notion e no banco local. */
export async function setNotionTaskDoneAction(taskId: number, done: boolean, previous?: string): Promise<Result<null>> {
  const user = await requireUser();
  try {
    const [task, config] = await Promise.all([
      prisma.notionTask.findFirst({ where: { id: taskId, userId: user.id } }),
      getNotionConfig(user.id),
    ]);
    if (!config) return { ok: false, error: "O Notion está desconectado. Conecte em Ajustes." };
    if (!task) return { ok: false, error: "Tarefa não encontrada." };

    const status = await setNotionTaskDone(config, task.notionPageId, done, previous);
    await prisma.notionTask.update({ where: { id: task.id }, data: { ...status, completedAt: done ? new Date() : null } });
    revalidatePath("/");
    return { ok: true, data: null };
  } catch (error) {
    return fail(error);
  }
}

/** Muda a data no Notion e no banco local. Devolve a anterior, para desfazer. */
export async function moveTaskAction(taskId: number, date: string | null): Promise<Result<{ previous: string | null }>> {
  const user = await requireUser();
  if (date !== null && !isDateKey(date)) return { ok: false, error: "Data inválida." };
  try {
    const [task, config] = await Promise.all([
      prisma.notionTask.findFirst({ where: { id: taskId, userId: user.id } }),
      getNotionConfig(user.id),
    ]);
    if (!config) return { ok: false, error: "O Notion está desconectado. Conecte em Ajustes." };
    if (!task) return { ok: false, error: "Tarefa não encontrada." };

    await setNotionTaskDate(config, task.notionPageId, date);
    await prisma.notionTask.update({ where: { id: task.id }, data: { scheduledDate: date } });
    revalidatePath("/");
    return { ok: true, data: { previous: task.scheduledDate } };
  } catch (error) {
    return fail(error);
  }
}

/** Lista as bases que a integração enxerga, para escolher na tela. */
export async function listNotionDatabasesAction(typedToken: string): Promise<Result<{ id: string; title: string; url: string }[]>> {
  const user = await requireUser();
  try {
    const token = await resolveToken(user.id, typedToken);
    const databases = await listNotionDatabases(token);
    if (databases.length === 0) {
      return {
        ok: false,
        error: "A integração ainda não enxerga nenhuma base. No Notion, abra a base → ••• → Conexões e adicione a integração.",
      };
    }
    return { ok: true, data: databases };
  } catch (error) {
    return fail(error);
  }
}

/** Valida token + base, salva a conexão e faz a primeira sincronização. */
export async function connectNotionAction(input: { token: string; database: string }): Promise<Result<{ title: string; count: number }>> {
  const user = await requireUser();
  try {
    const token = await resolveToken(user.id, input.token);
    const databaseId = parseNotionId(input.database);
    if (!databaseId) return { ok: false, error: "Escolha uma base ou cole o link dela." };

    await notionFetch(token, "/users/me"); // token válido?
    const info = await describeNotionDatabase(token, databaseId);
    if (!info.mapping.status) {
      return { ok: false, error: `A base "${info.title}" não tem uma propriedade de Status ou caixa de seleção para marcar as tarefas.` };
    }

    const changedDatabase = await prisma.user.findFirst({
      where: { id: user.id, notionDatabaseId: { not: databaseId } },
      select: { id: true },
    });
    await prisma.$transaction([
      // Trocou de base: as tarefas antigas saem.
      ...(changedDatabase ? [prisma.notionTask.deleteMany({ where: { userId: user.id } })] : []),
      prisma.user.update({
        where: { id: user.id },
        data: {
          notionToken: token,
          notionDatabaseId: databaseId,
          notionDatabaseTitle: info.title,
          notionSyncedAt: null,
          notionSyncError: null,
        },
      }),
    ]);

    await setEnabled(user.id, "notion", true);
    const sync = await syncNotionTasks(user.id, { force: true });
    revalidatePath("/", "layout");
    if (!sync.ok) return { ok: false, error: sync.error ?? "Falha na primeira sincronização." };
    return { ok: true, data: { title: info.title, count: sync.count ?? 0 } };
  } catch (error) {
    return fail(error);
  }
}

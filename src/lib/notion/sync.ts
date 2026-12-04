import { day, today } from "@/utils/date";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { sameName } from "@/lib/tasks/areas";
import { spawnNext } from "@/lib/tasks/recurring";
import { getNotionConfig, type NotionConfig } from "@/lib/notion/config";
import { type NotionBase, openBase, pushTask } from "./mirror";
import { fetchNotionPage, fetchNotionTasks, type NotionTaskData, trashNotionTask } from "./tasks";

/**
 * O Notion é uma cópia das tarefas daqui. Cada sincronização manda primeiro o
 * que mudou aqui e depois traz o que mudou lá. Numa mesma tarefa, vale a mudança
 * daqui que ainda não foi enviada.
 */

interface NotionSyncResult {
  ok: boolean;
  skipped?: boolean;
  count?: number;
  error?: string;
}

/**
 * Uma sincronização por vez, e um envio por vez, para cada pessoa. No globalThis
 * porque o Next carrega este arquivo mais de uma vez (páginas e ações), e um envio
 * em dobro criaria a mesma página duas vezes no Notion.
 */
const globalForSync = globalThis as unknown as { notionSync?: { running: Map<number, Promise<NotionSyncResult>>; pushing: Map<number, Promise<PushResult>> } };
const { running, pushing } = (globalForSync.notionSync ??= { running: new Map(), pushing: new Map() });

/** Quantas tarefas vão por rodada, e quantas rodadas por sincronização. */
const PUSH_BATCH = 50;
const PUSH_ROUNDS = 5;
/** Concluídas há mais que isso não vão para uma base nova. */
const RECENT_DAYS = 7;
/** Quantas tarefas sumidas da consulta são conferidas uma a uma. */
const MAX_MISSING = 25;

interface PushResult {
  pushed: number;
  failed: number;
  more: boolean;
  error?: string;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function push(userId: number, known?: NotionBase): Promise<PushResult> {
  const config = known?.config ?? (await getNotionConfig(userId));
  if (!config) return { pushed: 0, failed: 0, more: false };

  const since = day(today()).subtract(RECENT_DAYS, "day").toDate();
  const ids = await prisma.taskItem.findMany({
    where: {
      userId,
      OR: [{ notionDirty: true }, { notionPageId: null, OR: [{ statusGroup: { not: "done" } }, { completedAt: { gte: since } }] }],
    },
    select: { id: true, notionPageId: true },
    orderBy: { id: "asc" },
    take: PUSH_BATCH,
  });
  if (ids.length === 0) return { pushed: 0, failed: 0, more: false };

  const base = known ?? (await openBase(config));
  const result: PushResult = { pushed: 0, failed: 0, more: ids.length === PUSH_BATCH };
  for (const { id, notionPageId } of ids) {
    try {
      // Lida de novo na hora de ir: pode ter mudado, ou ganhado página, desde a lista.
      const task = await prisma.taskItem.findUnique({ where: { id } });
      if (!task || (notionPageId === null && task.notionPageId !== null && !task.notionDirty)) continue;
      const link = await pushTask(base, task);
      const current = await prisma.taskItem.findUnique({ where: { id: task.id }, select: { updatedAt: true } });
      if (!current) {
        // Apagada enquanto ia: a página criada não tem mais par aqui.
        if (link && !task.notionPageId) await trashNotionTask(config, link.notionPageId).catch(() => null);
        continue;
      }
      // Mudou de novo enquanto ia: guarda a página e manda outra vez depois.
      const changed = current.updatedAt.getTime() !== task.updatedAt.getTime();
      await prisma.taskItem.update({
        where: { id: task.id },
        data: link
          ? { ...link, syncedAt: new Date(), notionDirty: changed }
          : { notionPageId: null, url: null, notionEditedAt: null, notionDirty: true },
      });
      result.pushed++;
    } catch (error) {
      result.failed++;
      result.error = message(error);
    }
  }
  return result;
}

/**
 * Manda para o Notion o que mudou aqui. Chamado depois de cada mudança (pelo `after`
 * das ações) e no começo de cada sincronização. Sem o Notion, não faz nada.
 */
export function pushPending(userId: number, base?: NotionBase): Promise<PushResult> {
  const previous = pushing.get(userId) ?? Promise.resolve(null);
  const job = previous.then(() => push(userId, base));
  const settled = job.catch((error: unknown): PushResult => ({ pushed: 0, failed: 1, more: false, error: message(error) }));
  pushing.set(userId, settled);
  void settled.finally(() => pushing.get(userId) === settled && pushing.delete(userId));
  return settled;
}

/** Manda as páginas de tarefas apagadas aqui para a lixeira do Notion. */
export async function trashPages(userId: number, pageIds: string[]) {
  const config = await getNotionConfig(userId);
  if (!config) return;
  for (const id of pageIds) await trashNotionTask(config, id).catch(() => null);
}

/** As áreas da base que ainda não existem aqui. */
async function importAreas(userId: number, base: NotionBase) {
  const local = await prisma.area.findMany({ where: { userId }, select: { name: true } });
  const missing = base.options.areas.filter((a) => !local.some((l) => sameName(l.name, a.name)));
  if (missing.length > 0) {
    await prisma.area.createMany({ data: missing.map((a) => ({ userId, name: a.name, color: a.color ?? "gray" })) });
  }
}

const fieldsOf = (t: NotionTaskData) => ({
  title: t.title,
  status: t.status,
  statusGroup: t.statusGroup,
  area: t.area,
  areaColor: t.areaColor,
  priority: t.priority,
  effort: t.effort,
  recurrence: t.recurrence,
  scheduledDate: t.scheduledDate,
  dueDate: t.dueDate,
  url: t.url,
  notionEditedAt: t.notionEditedAt,
});

/**
 * A cópia nova de uma tarefa que se repete herda da anterior o que só existe aqui:
 * o horário, a duração e a regra. Assim, "academia às 19h" vale para os próximos dias também.
 */
async function carried(userId: number, t: NotionTaskData) {
  if (!t.recurrence || /^(única|unica|once)$/i.test(t.recurrence)) return {};
  const last = await prisma.taskItem.findFirst({
    where: { userId, title: t.title, recurrence: t.recurrence },
    orderBy: [{ scheduledDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    select: { startTime: true, minutes: true, repeat: true },
  });
  return last ? { startTime: last.startTime, minutes: last.minutes, repeat: last.repeat } : {};
}

/** Traz o que mudou no Notion. Devolve quantas tarefas vieram de lá. */
async function pull(userId: number, config: NotionConfig, base: NotionBase) {
  const { tasks } = await fetchNotionTasks(config, base.mapping);
  const now = new Date();
  const linked = await prisma.taskItem.findMany({
    where: { userId, notionPageId: { not: null } },
    select: { id: true, notionPageId: true, notionEditedAt: true, notionDirty: true, statusGroup: true, completedAt: true, recurrence: true },
  });
  const byPage = new Map(linked.map((t) => [t.notionPageId!, t]));
  const firstTime = linked.length === 0;

  /** O Notion não guarda quando a tarefa foi concluída: vale a edição em que ela mudou de status. */
  const completedAt = (t: NotionTaskData, before: (typeof linked)[number] | undefined) => {
    if (t.statusGroup !== "done") return null;
    if (before?.statusGroup === "done") return before.completedAt;
    // Na primeira vez não dá para saber o que foi concluído hoje.
    return firstTime ? null : t.notionEditedAt;
  };

  const apply = async (t: NotionTaskData) => {
    const before = byPage.get(t.notionPageId);
    if (!before) {
      // Uma cópia que o modelo do Notion fez de uma ocorrência que o Jarvis já criou:
      // liga a página a ela, ou deixa a página de fora se a ocorrência já tem a sua.
      const date = t.scheduledDate ?? t.dueDate;
      const twin =
        date && t.recurrence && !/^(única|unica|once)$/i.test(t.recurrence)
          ? await prisma.taskItem.findFirst({ where: { userId, title: t.title, statusGroup: { not: "done" }, OR: [{ scheduledDate: date }, { scheduledDate: null, dueDate: date }] } })
          : null;
      if (twin) {
        if (!twin.notionPageId) await prisma.taskItem.update({ where: { id: twin.id }, data: { notionPageId: t.notionPageId, url: t.url, notionEditedAt: t.notionEditedAt, syncedAt: now } });
        return;
      }
      await prisma.taskItem.create({
        data: { userId, notionPageId: t.notionPageId, ...fieldsOf(t), ...(await carried(userId, t)), completedAt: completedAt(t, undefined), createdAt: t.notionEditedAt, syncedAt: now },
      });
      return;
    }
    if (before.notionDirty) return;
    if (before.notionEditedAt && before.notionEditedAt.getTime() >= t.notionEditedAt.getTime()) return;
    // A Recorrência mudou lá: a regra daqui sai, e vale a do rótulo novo.
    const relabeled = before.recurrence !== t.recurrence ? { repeat: null } : {};
    const updated = await prisma.taskItem.update({ where: { id: before.id }, data: { ...fieldsOf(t), ...relabeled, completedAt: completedAt(t, before), syncedAt: now } });
    // Concluída lá: a próxima nasce aqui.
    if (before.statusGroup !== "done" && t.statusGroup === "done") await spawnNext(updated, today());
  };

  for (const t of tasks) await apply(t);

  // As abertas aqui que não vieram: apagadas lá, ou concluídas há mais de uma semana.
  const seen = new Set(tasks.map((t) => t.notionPageId));
  const missing = linked.filter((t) => !seen.has(t.notionPageId!) && t.statusGroup !== "done" && !t.notionDirty).slice(0, MAX_MISSING);
  for (const t of missing) {
    const page = await fetchNotionPage(config, base.mapping, t.notionPageId!);
    if (page === "archived") {
      // Apagada lá de propósito: sai daqui também.
      await prisma.taskItem.delete({ where: { id: t.id } });
      await prisma.task.updateMany({ where: { userId, taskItemId: t.id }, data: { taskItemId: null } });
    } else if (page === "missing") {
      // Sem como saber o que houve, a tarefa fica, e ganha uma página nova no próximo envio.
      await prisma.taskItem.update({ where: { id: t.id }, data: { notionPageId: null, url: null, notionEditedAt: null, notionDirty: true } });
    } else await apply(page);
  }
  return tasks.length;
}

/**
 * Envia e traz as mudanças. Sem `force`, só se a última vez foi há mais de
 * NOTION_SYNC_MINUTES.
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
    const base = await openBase(config);
    await importAreas(userId, base);

    let failed: string | undefined;
    for (let round = 0; round < PUSH_ROUNDS; round++) {
      const sent = await pushPending(userId, base);
      failed ??= sent.error;
      if (!sent.more || sent.failed > 0) break;
    }

    const count = await pull(userId, config, base);
    // O que perdeu a página lá ganha uma nova agora, sem esperar a próxima vez.
    const again = await pushPending(userId, base);
    failed ??= again.error;
    await prisma.user.update({ where: { id: userId }, data: { notionSyncedAt: new Date(), notionSyncError: failed ?? null } });
    return failed ? { ok: false, count, error: failed } : { ok: true, count };
  } catch (error) {
    const text = message(error);
    await prisma.user.update({ where: { id: userId }, data: { notionSyncError: text, notionSyncedAt: new Date() } });
    return { ok: false, error: text };
  }
}

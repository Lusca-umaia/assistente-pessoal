import { day, today as getToday } from "@/lib/date";
import { prisma } from "@/lib/prisma";
import { getNotionConfig } from "@/services/notion/client";
import { createNotionTask, setNotionTaskDate, trashNotionTask } from "@/services/notion/tasks";
import { MAX_DAYS_AHEAD, type ProposalInput } from "./proposal";

/** Quantas mudanças sugeridas pela IA podem ser gravadas por dia. */
export const AI_CHANGES_PER_DAY = 25;

export interface ApplyResult {
  created: string[];
  moved: string[];
  failed: { title: string; error: string }[];
  /** Mudanças gravadas, para desfazer. */
  changeIds: number[];
}

const DISCONNECTED = "O Notion está desconectado. Conecte em Integrações.";

function checkDate(date: string | null, label: string) {
  if (date === null) return;
  const parsed = day(date);
  if (!parsed.isValid() || parsed.format("YYYY-MM-DD") !== date) throw new Error(`${label}: data inválida.`);
  const today = day(getToday());
  if (parsed.isBefore(today)) throw new Error(`${label}: a data já passou.`);
  if (parsed.diff(today, "day") > MAX_DAYS_AHEAD) throw new Error(`${label}: a data está longe demais.`);
}

/** Grava a proposta confirmada, um item por vez. O que falhar não impede o resto. */
export async function applyProposal(userId: number, { origin, items }: ProposalInput): Promise<ApplyResult> {
  const config = await getNotionConfig(userId);
  if (!config) throw new Error(DISCONNECTED);

  if (origin === "ia") {
    const used = await prisma.taskChange.count({ where: { userId, origin: "ia", createdAt: { gte: day(getToday()).startOf("day").toDate() } } });
    if (used + items.length > AI_CHANGES_PER_DAY) throw new Error(`A IA já fez ${used} mudanças hoje, e o limite é ${AI_CHANGES_PER_DAY}.`);
  }

  const result: ApplyResult = { created: [], moved: [], failed: [], changeIds: [] };
  for (const item of items) {
    const title = item.kind === "create" ? item.fields.title : `tarefa ${item.taskId}`;
    try {
      if (item.kind === "create") {
        checkDate(item.fields.when, "Quando");
        checkDate(item.fields.due, "Prazo");
        if (item.meetingTaskId !== null) {
          const meeting = await prisma.task.findFirst({ where: { id: item.meetingTaskId, userId, notionPageId: null } });
          if (!meeting) throw new Error("Esta tarefa de reunião já foi levada para o Notion.");
        }
        const task = await createNotionTask(config, item.fields);
        await prisma.notionTask.upsert({
          where: { userId_notionPageId: { userId, notionPageId: task.notionPageId } },
          create: { userId, ...task },
          update: task,
        });
        if (item.meetingTaskId !== null) {
          await prisma.task.updateMany({ where: { id: item.meetingTaskId, userId }, data: { notionPageId: task.notionPageId } });
        }
        const change = await prisma.taskChange.create({
          data: { userId, kind: "create", origin, notionPageId: task.notionPageId, title: task.title, after: task.scheduledDate, meetingTaskId: item.meetingTaskId },
        });
        result.changeIds.push(change.id);
        result.created.push(task.title);
      } else {
        checkDate(item.to, "Quando");
        const task = await prisma.notionTask.findFirst({ where: { id: item.taskId, userId } });
        if (!task) throw new Error("Tarefa não encontrada.");
        await setNotionTaskDate(config, task.notionPageId, item.to);
        await prisma.notionTask.update({ where: { id: task.id }, data: { scheduledDate: item.to } });
        const change = await prisma.taskChange.create({
          data: { userId, kind: "move", origin, notionPageId: task.notionPageId, title: task.title, before: task.scheduledDate, after: item.to },
        });
        result.changeIds.push(change.id);
        result.moved.push(task.title);
      }
    } catch (error) {
      result.failed.push({ title, error: error instanceof Error ? error.message : "Não foi possível gravar." });
    }
  }
  return result;
}

/** Desfaz mudanças do próprio Jarvis: a criada vai para a lixeira do Notion, a remarcada volta. */
export async function undoChanges(userId: number, ids: number[]): Promise<{ undone: number; failed: number }> {
  const config = await getNotionConfig(userId);
  if (!config) throw new Error(DISCONNECTED);

  // Só o que o Jarvis registrou e ainda não foi desfeito, do mais novo para o mais antigo.
  const changes = await prisma.taskChange.findMany({ where: { userId, id: { in: ids }, undoneAt: null }, orderBy: { id: "desc" } });
  let failed = 0;
  for (const change of changes) {
    try {
      if (change.kind === "create") {
        await trashNotionTask(config, change.notionPageId);
        await prisma.notionTask.deleteMany({ where: { userId, notionPageId: change.notionPageId } });
        if (change.meetingTaskId !== null) await prisma.task.updateMany({ where: { id: change.meetingTaskId, userId }, data: { notionPageId: null } });
      } else {
        await setNotionTaskDate(config, change.notionPageId, change.before);
        await prisma.notionTask.updateMany({ where: { userId, notionPageId: change.notionPageId }, data: { scheduledDate: change.before } });
      }
      await prisma.taskChange.update({ where: { id: change.id }, data: { undoneAt: new Date() } });
    } catch {
      failed++;
    }
  }
  return { undone: changes.length - failed, failed };
}

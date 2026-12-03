import { day, today as getToday } from "@/utils/date";
import { prisma } from "@/lib/prisma";
import type { ProposalInput } from "@/utils/validations/task-schema";
import { MAX_DAYS_AHEAD } from "./proposal";
import { createTask, deleteTask, setTaskDate } from "./store";

/** Quantas mudanças sugeridas pela IA podem ser gravadas por dia. */
const AI_CHANGES_PER_DAY = 25;

export interface ApplyResult {
  created: string[];
  moved: string[];
  failed: { title: string; error: string }[];
  /** Mudanças gravadas, para desfazer. */
  changeIds: number[];
}

function checkDate(date: string | null, label: string) {
  if (date === null) return;
  const parsed = day(date);
  if (!parsed.isValid() || parsed.format("YYYY-MM-DD") !== date) throw new Error(`${label}: data inválida.`);
  const today = day(getToday());
  if (parsed.isBefore(today)) throw new Error(`${label}: a data já passou.`);
  if (parsed.diff(today, "day") > MAX_DAYS_AHEAD) throw new Error(`${label}: a data está longe demais.`);
}

/**
 * Grava a proposta confirmada, um item por vez, nas tarefas daqui. O que falhar não
 * impede o resto. A cópia no Notion vai depois (src/lib/notion/later.ts).
 */
export async function applyProposal(userId: number, { origin, items }: ProposalInput): Promise<ApplyResult> {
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
          const meeting = await prisma.task.findFirst({ where: { id: item.meetingTaskId, userId, taskItemId: null } });
          if (!meeting) throw new Error("Esta tarefa de reunião já foi levada para as tarefas.");
        }
        const task = await createTask(userId, item.fields);
        if (item.meetingTaskId !== null) {
          await prisma.task.updateMany({ where: { id: item.meetingTaskId, userId }, data: { taskItemId: task.id } });
        }
        const change = await prisma.taskChange.create({
          data: { userId, kind: "create", origin, taskId: task.id, title: task.title, after: task.scheduledDate, meetingTaskId: item.meetingTaskId },
        });
        result.changeIds.push(change.id);
        result.created.push(task.title);
      } else {
        checkDate(item.to, "Quando");
        const moved = await setTaskDate(userId, item.taskId, item.to);
        if (!moved) throw new Error("Tarefa não encontrada.");
        const change = await prisma.taskChange.create({
          data: { userId, kind: "move", origin, taskId: item.taskId, title: moved.title, before: moved.previous, after: item.to },
        });
        result.changeIds.push(change.id);
        result.moved.push(moved.title);
      }
    } catch (error) {
      result.failed.push({ title, error: error instanceof Error ? error.message : "Não foi possível gravar." });
    }
  }
  return result;
}

/**
 * Desfaz mudanças do próprio Jarvis: a criada é apagada, a remarcada volta.
 * Devolve as páginas do Notion que devem ir para a lixeira de lá.
 */
export async function undoChanges(userId: number, ids: number[]) {
  // Só o que o Jarvis registrou e ainda não foi desfeito, do mais novo para o mais antigo.
  const changes = await prisma.taskChange.findMany({ where: { userId, id: { in: ids }, undoneAt: null }, orderBy: { id: "desc" } });
  const pages: string[] = [];
  let failed = 0;
  for (const change of changes) {
    try {
      if (change.kind === "create") {
        const removed = await deleteTask(userId, change.taskId);
        if (removed?.notionPageId) pages.push(removed.notionPageId);
      } else if (!(await setTaskDate(userId, change.taskId, change.before))) {
        throw new Error("Tarefa não encontrada.");
      }
      await prisma.taskChange.update({ where: { id: change.id }, data: { undoneAt: new Date() } });
    } catch {
      failed++;
    }
  }
  return { undone: changes.length - failed, failed, pages };
}

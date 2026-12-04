import { z } from "zod";
import { day, today as getToday } from "@/utils/date";
import { prisma } from "@/lib/prisma";
import type { ProposalInput } from "@/utils/validations/task-schema";
import { MAX_DAYS_AHEAD, type TaskFields } from "./proposal";
import { createTask, deleteTask, setTaskDate, updateTask } from "./store";
import { effectiveRepeat } from "./repeat";

/** Quantas mudanças sugeridas pela IA podem ser gravadas por dia. */
const AI_CHANGES_PER_DAY = 25;

export interface ApplyResult {
  created: string[];
  moved: string[];
  edited: string[];
  deleted: string[];
  /** `index`: a posição do item na proposta. */
  failed: { index: number; title: string; error: string }[];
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

/** A tarefa inteira, guardada antes de editar ou apagar, para desfazer. */
const snapshotSchema = z.object({
  title: z.string(),
  status: z.string().nullable(),
  statusGroup: z.string(),
  area: z.string().nullable(),
  priority: z.string().nullable(),
  effort: z.string().nullable(),
  recurrence: z.string().nullable(),
  // Mudanças gravadas antes da duração existir não a têm.
  minutes: z.number().int().nullable().optional(),
  startTime: z.string().nullable().optional(),
  repeat: z.string().nullable().optional(),
  scheduledDate: z.string().nullable(),
  dueDate: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
  /** Tarefas de reunião que tinham sido levadas para esta. */
  meetingTaskIds: z.array(z.number().int()),
});
type Snapshot = z.infer<typeof snapshotSchema>;

async function snapshotOf(userId: number, id: number): Promise<{ snapshot: Snapshot; fields: TaskFields } | null> {
  const task = await prisma.taskItem.findFirst({ where: { id, userId } });
  if (!task) return null;
  const meetings = await prisma.task.findMany({ where: { userId, taskItemId: id }, select: { id: true } });
  return {
    snapshot: {
      title: task.title,
      status: task.status,
      statusGroup: task.statusGroup,
      area: task.area,
      priority: task.priority,
      effort: task.effort,
      recurrence: task.recurrence,
      minutes: task.minutes,
      startTime: task.startTime,
      repeat: task.repeat,
      scheduledDate: task.scheduledDate,
      dueDate: task.dueDate,
      completedAt: task.completedAt?.toISOString() ?? null,
      createdAt: task.createdAt.toISOString(),
      meetingTaskIds: meetings.map((m) => m.id),
    },
    fields: {
      title: task.title,
      area: task.area,
      when: task.scheduledDate,
      due: task.dueDate,
      priority: task.priority,
      effort: task.effort,
      repeat: effectiveRepeat(task.repeat, task.recurrence, task.scheduledDate ?? task.dueDate),
      minutes: task.minutes,
      time: task.startTime,
    },
  };
}

/**
 * Grava a proposta confirmada, um item por vez, nas tarefas daqui. O que falhar não
 * impede o resto. A cópia no Notion vai depois (src/lib/notion/later.ts); `pages` são
 * as páginas de tarefas apagadas, que vão para a lixeira de lá.
 */
export async function applyProposal(userId: number, { origin, items }: ProposalInput): Promise<ApplyResult & { pages: string[] }> {
  if (origin === "ia") {
    const used = await prisma.taskChange.count({ where: { userId, origin: "ia", createdAt: { gte: day(getToday()).startOf("day").toDate() } } });
    if (used + items.length > AI_CHANGES_PER_DAY) throw new Error(`A IA já fez ${used} mudanças hoje, e o limite é ${AI_CHANGES_PER_DAY}.`);
  }

  const result: ApplyResult & { pages: string[] } = { created: [], moved: [], edited: [], deleted: [], failed: [], changeIds: [], pages: [] };
  const record = async (data: { kind: string; taskId: number; title: string; before?: string | null; after?: string | null; meetingTaskId?: number | null; snapshot?: Snapshot }) => {
    const change = await prisma.taskChange.create({ data: { userId, origin, ...data } });
    result.changeIds.push(change.id);
  };

  for (const [index, item] of items.entries()) {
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
        await record({ kind: "create", taskId: task.id, title: task.title, after: task.scheduledDate, meetingTaskId: item.meetingTaskId });
        result.created.push(task.title);
      } else if (item.kind === "move") {
        checkDate(item.to, "Quando");
        const moved = await setTaskDate(userId, item.taskId, item.to);
        if (!moved) throw new Error("Tarefa não encontrada.");
        await record({ kind: "move", taskId: item.taskId, title: moved.title, before: moved.previous, after: item.to });
        result.moved.push(moved.title);
      } else if (item.kind === "edit") {
        const saved = await snapshotOf(userId, item.taskId);
        if (!saved) throw new Error("Tarefa não encontrada.");
        // Só as datas que mudam precisam ser de hoje em diante.
        if (item.changes.when !== undefined) checkDate(item.changes.when, "Quando");
        if (item.changes.due !== undefined) checkDate(item.changes.due, "Prazo");
        const next = { ...saved.fields, ...item.changes };
        if (next.when && next.due && next.when > next.due) throw new Error("O dia marcado é depois do prazo.");
        await updateTask(userId, item.taskId, next);
        await record({ kind: "edit", taskId: item.taskId, title: next.title.trim(), snapshot: saved.snapshot });
        result.edited.push(next.title.trim());
      } else {
        const saved = await snapshotOf(userId, item.taskId);
        if (!saved) throw new Error("Tarefa não encontrada.");
        const removed = await deleteTask(userId, item.taskId);
        if (removed?.notionPageId) result.pages.push(removed.notionPageId);
        await record({ kind: "delete", taskId: item.taskId, title: saved.snapshot.title, snapshot: saved.snapshot });
        result.deleted.push(saved.snapshot.title);
      }
    } catch (error) {
      result.failed.push({ index, title, error: error instanceof Error ? error.message : "Não foi possível gravar." });
    }
  }
  return result;
}

/** Os campos da tarefa como estavam, com a cor da área de agora. */
async function restoredFields(userId: number, s: Snapshot) {
  const area = s.area ? await prisma.area.findUnique({ where: { userId_name: { userId, name: s.area } } }) : null;
  return {
    title: s.title,
    status: s.status,
    statusGroup: s.statusGroup,
    area: s.area,
    areaColor: area?.color ?? null,
    priority: s.priority,
    effort: s.effort,
    recurrence: s.recurrence,
    minutes: s.minutes ?? null,
    startTime: s.startTime ?? null,
    repeat: s.repeat ?? null,
    scheduledDate: s.scheduledDate,
    dueDate: s.dueDate,
    completedAt: s.completedAt ? new Date(s.completedAt) : null,
    notionDirty: true,
  };
}

/**
 * Desfaz mudanças do próprio Jarvis: a criada é apagada, a remarcada e a editada
 * voltam como estavam, e a apagada volta a existir. Devolve as páginas do Notion
 * que devem ir para a lixeira de lá.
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
      } else if (change.kind === "move") {
        if (!(await setTaskDate(userId, change.taskId, change.before))) throw new Error("Tarefa não encontrada.");
      } else {
        const snapshot = snapshotSchema.parse(change.snapshot);
        const data = await restoredFields(userId, snapshot);
        if (change.kind === "edit") {
          const updated = await prisma.taskItem.updateMany({ where: { id: change.taskId, userId }, data });
          if (updated.count === 0) throw new Error("Tarefa não encontrada.");
        } else {
          // Volta como tarefa nova; com o Notion, ganha uma página nova lá.
          const task = await prisma.taskItem.create({ data: { userId, ...data, createdAt: new Date(snapshot.createdAt) } });
          await prisma.task.updateMany({ where: { userId, id: { in: snapshot.meetingTaskIds }, taskItemId: null }, data: { taskItemId: task.id } });
          await prisma.taskChange.update({ where: { id: change.id }, data: { taskId: task.id } });
        }
      }
      await prisma.taskChange.update({ where: { id: change.id }, data: { undoneAt: new Date() } });
    } catch {
      failed++;
    }
  }
  return { undone: changes.length - failed, failed, pages };
}

import type { TaskItem } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { groupForName } from "@/lib/notion/schema";
import { getTaskOptions } from "./options";
import type { TaskFields } from "./proposal";

/**
 * As tarefas no banco daqui. Toda mudança marca `notionDirty`: com o Notion
 * conectado, ela vai para lá em seguida (src/lib/notion/sync.ts).
 */

export const STATUS = { todo: "A fazer", doing: "Fazendo", done: "Feito" } as const;

/** Só valores que existem nas opções: os mesmos que a ficha mostra. */
async function check(userId: number, fields: TaskFields) {
  const options = await getTaskOptions(userId);
  const allowed = (label: string, value: string | null, list: string[]) => {
    if (value !== null && !list.includes(value)) throw new Error(`"${value}" não existe em ${label}.`);
  };
  allowed("Área", fields.area, options.areas.map((a) => a.name));
  allowed("Prioridade", fields.priority, options.priorities);
  allowed("Esforço", fields.effort, options.efforts);
  allowed("Recorrência", fields.recurrence, options.recurrences);
  return options;
}

export async function createTask(userId: number, fields: TaskFields): Promise<TaskItem> {
  const title = fields.title.trim();
  if (!title) throw new Error("A tarefa precisa de um nome.");
  const options = await check(userId, fields);
  return prisma.taskItem.create({
    data: {
      userId,
      title,
      status: STATUS.todo,
      statusGroup: "todo",
      area: fields.area,
      areaColor: options.areas.find((a) => a.name === fields.area)?.color ?? null,
      priority: fields.priority,
      effort: fields.effort,
      recurrence: fields.recurrence,
      minutes: fields.minutes,
      startTime: fields.time,
      scheduledDate: fields.when,
      dueDate: fields.due,
      notionDirty: true,
    },
  });
}

/** Edita os campos da tarefa. Null se ela não existe. */
export async function updateTask(userId: number, id: number, fields: TaskFields) {
  const task = await prisma.taskItem.findFirst({ where: { id, userId }, select: { id: true } });
  if (!task) return null;
  const title = fields.title.trim();
  if (!title) throw new Error("A tarefa precisa de um nome.");
  const options = await check(userId, fields);
  return prisma.taskItem.update({
    where: { id },
    data: {
      title,
      area: fields.area,
      areaColor: options.areas.find((a) => a.name === fields.area)?.color ?? null,
      priority: fields.priority,
      effort: fields.effort,
      recurrence: fields.recurrence,
      minutes: fields.minutes,
      startTime: fields.time,
      scheduledDate: fields.when,
      dueDate: fields.due,
      notionDirty: true,
    },
  });
}

/** Conclui ou reabre. Ao reabrir, volta para o status de antes (por exemplo, "Fazendo"). */
export async function setTaskDone(userId: number, id: number, done: boolean, previous?: string | null) {
  const task = await prisma.taskItem.findFirst({ where: { id, userId }, select: { id: true } });
  if (!task) return null;
  const back = previous && groupForName(previous) !== "done" ? previous : null;
  return prisma.taskItem.update({
    where: { id },
    data: {
      status: done ? STATUS.done : (back ?? STATUS.todo),
      statusGroup: done ? "done" : back ? groupForName(back) : "todo",
      completedAt: done ? new Date() : null,
      notionDirty: true,
    },
  });
}

/** Muda o "Quando". Devolve o dia de antes, para desfazer; null se a tarefa não existe. */
export async function setTaskDate(userId: number, id: number, date: string | null) {
  const task = await prisma.taskItem.findFirst({ where: { id, userId }, select: { id: true, title: true, scheduledDate: true } });
  if (!task) return null;
  await prisma.taskItem.update({ where: { id }, data: { scheduledDate: date, notionDirty: true } });
  return { previous: task.scheduledDate, title: task.title };
}

/** Apaga daqui. Devolve a página do Notion, se havia, para ir para a lixeira de lá. */
export async function deleteTask(userId: number, id: number) {
  const task = await prisma.taskItem.findFirst({ where: { id, userId }, select: { id: true, notionPageId: true } });
  if (!task) return null;
  await prisma.taskItem.delete({ where: { id } });
  await prisma.task.updateMany({ where: { userId, taskItemId: id }, data: { taskItemId: null } });
  return { notionPageId: task.notionPageId };
}

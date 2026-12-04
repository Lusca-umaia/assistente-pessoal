import type { TaskItem } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { groupForName } from "@/lib/notion/schema";
import { getTaskOptions } from "./options";
import type { TaskFields } from "./proposal";
import { effectiveRepeat, firstOccurrence, labelFor } from "./repeat";
import { spawnNext, unspawn } from "./recurring";
import { today } from "@/utils/date";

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
  return options;
}

/**
 * O dia da tarefa. Sem dia e com repetição, a primeira ocorrência a partir de hoje. Com
 * a regra nova (ou na criação), um dia fora dela vai para a ocorrência seguinte: "a cada
 * 2 semanas, no sábado" marcada numa sexta fica para o sábado. Mudar só o dia, sem mexer
 * na regra, é remarcar esta vez, e o dia escolhido fica.
 */
function scheduledFor(fields: TaskFields, ruleIsNew: boolean): string | null {
  if (!fields.when) return fields.repeat && !fields.due ? firstOccurrence(fields.repeat, today()) : null;
  if (!ruleIsNew || !fields.repeat) return fields.when;
  const onRule = firstOccurrence(fields.repeat, fields.when);
  return onRule && (!fields.due || onRule <= fields.due) ? onRule : fields.when;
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
      // O Notion só tem o rótulo; a regra inteira fica aqui.
      recurrence: labelFor(fields.repeat, options.recurrences),
      repeat: fields.repeat,
      minutes: fields.minutes,
      startTime: fields.time,
      scheduledDate: scheduledFor(fields, true),
      dueDate: fields.due,
      notionDirty: true,
    },
  });
}

/** Edita os campos da tarefa. Null se ela não existe. */
export async function updateTask(userId: number, id: number, fields: TaskFields) {
  const task = await prisma.taskItem.findFirst({ where: { id, userId }, select: { id: true, repeat: true, recurrence: true, scheduledDate: true, dueDate: true } });
  if (!task) return null;
  const title = fields.title.trim();
  if (!title) throw new Error("A tarefa precisa de um nome.");
  const options = await check(userId, fields);
  // Um rótulo sem regra (repete toda semana, mas sem dia para saber qual) fica como está.
  const rule = effectiveRepeat(task.repeat, task.recurrence, task.scheduledDate ?? task.dueDate);
  const unknownRule = !rule;
  const recurrence = fields.repeat ? labelFor(fields.repeat, options.recurrences) : unknownRule ? task.recurrence : null;
  return prisma.taskItem.update({
    where: { id },
    data: {
      title,
      area: fields.area,
      areaColor: options.areas.find((a) => a.name === fields.area)?.color ?? null,
      priority: fields.priority,
      effort: fields.effort,
      // O Notion só tem o rótulo; a regra inteira fica aqui.
      recurrence,
      repeat: fields.repeat,
      minutes: fields.minutes,
      startTime: fields.time,
      scheduledDate: scheduledFor(fields, fields.repeat !== rule),
      dueDate: fields.due,
      notionDirty: true,
    },
  });
}

/**
 * Conclui ou reabre. Ao reabrir, volta para o status de antes (por exemplo, "Fazendo").
 * Se a tarefa repete, concluir faz nascer a próxima, e reabrir a tira; `trash` são as
 * páginas do Notion que saíram.
 */
export async function setTaskDone(userId: number, id: number, done: boolean, previous?: string | null) {
  const task = await prisma.taskItem.findFirst({ where: { id, userId } });
  if (!task) return null;
  const back = previous && groupForName(previous) !== "done" ? previous : null;
  const updated = await prisma.taskItem.update({
    where: { id },
    data: {
      status: done ? STATUS.done : (back ?? STATUS.todo),
      statusGroup: done ? "done" : back ? groupForName(back) : "todo",
      completedAt: done ? new Date() : null,
      notionDirty: true,
    },
  });
  const wasDone = task.statusGroup === "done";
  if (done && !wasDone) await spawnNext(updated, today());
  const trash = !done && wasDone ? await unspawn(task) : [];
  return { task: updated, trash };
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

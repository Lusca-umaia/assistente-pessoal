"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isDateKey } from "@/lib/date";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { type DraftTask, draftTasks } from "@/services/tasks/draft";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Marca uma tarefa do app como concluída ou reabre. */
export async function setTaskDone(taskId: number, done: boolean) {
  const user = await requireUser();

  await prisma.task.updateMany({
    where: { id: taskId, userId: user.id },
    data: { done, completedAt: done ? new Date() : null },
  });

  revalidatePath("/", "layout");
}

/** Edita o texto e o dia de uma tarefa (inclusive as que vieram de reuniões). */
export async function updateTaskAction(taskId: number, values: DraftTask): Promise<Result<null>> {
  const user = await requireUser();
  const parsed = newTasksSchema.element.safeParse(values);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira a tarefa." };

  const { count } = await prisma.task.updateMany({
    where: { id: taskId, userId: user.id },
    data: { description: parsed.data.description, dueDate: parsed.data.date },
  });
  if (count === 0) return { ok: false, error: "Tarefa não encontrada." };

  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

/** O que é preciso para recriar uma tarefa excluída (o "Desfazer"). */
export interface DeletedTask {
  description: string;
  dueDate: string | null;
  done: boolean;
  meetingId: number | null;
}

/**
 * Exclui uma tarefa, inclusive as que vieram de reuniões.
 * Observação: "Refazer resumo" recria as tarefas da reunião do zero.
 */
export async function deleteTaskAction(taskId: number): Promise<Result<DeletedTask>> {
  const user = await requireUser();
  const task = await prisma.task.findFirst({ where: { id: taskId, userId: user.id } });
  if (!task) return { ok: false, error: "Tarefa não encontrada." };

  await prisma.task.delete({ where: { id: task.id } });
  revalidatePath("/", "layout");
  return { ok: true, data: { description: task.description, dueDate: task.dueDate, done: task.done, meetingId: task.meetingId } };
}

/** Desfaz a exclusão, recriando a tarefa com os mesmos dados. */
export async function restoreTaskAction(task: DeletedTask): Promise<Result<null>> {
  const user = await requireUser();
  const parsed = newTasksSchema.element.safeParse({ description: task.description, date: task.dueDate });
  if (!parsed.success) return { ok: false, error: "Não foi possível desfazer." };

  // A reunião pode ter sido apagada nesse meio-tempo: aí a tarefa volta sem ela.
  const meeting = task.meetingId ? await prisma.meeting.findFirst({ where: { id: task.meetingId, userId: user.id } }) : null;
  await prisma.task.create({
    data: {
      userId: user.id,
      description: parsed.data.description,
      dueDate: parsed.data.date,
      done: task.done,
      completedAt: task.done ? new Date() : null,
      meetingId: meeting?.id ?? null,
    },
  });
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

/** Muda o dia de uma tarefa do app (null = sem data). */
export async function moveAppTaskAction(taskId: number, date: string | null): Promise<Result<{ previous: string | null }>> {
  const user = await requireUser();
  if (date !== null && !isDateKey(date)) return { ok: false, error: "Data inválida." };

  const task = await prisma.task.findFirst({ where: { id: taskId, userId: user.id } });
  if (!task) return { ok: false, error: "Tarefa não encontrada." };

  await prisma.task.update({ where: { id: task.id }, data: { dueDate: date } });
  revalidatePath("/", "layout");
  return { ok: true, data: { previous: task.dueDate } };
}

const newTasksSchema = z
  .array(
    z.object({
      description: z.string().trim().min(2, "Escreva a tarefa.").max(200),
      date: z.string().nullable().refine((d) => d === null || isDateKey(d), "Data inválida."),
    }),
  )
  .min(1)
  .max(20);

/** Salva as tarefas cadastradas pela pessoa (escritas à mão ou conferidas depois da IA). */
export async function createTasksAction(tasks: DraftTask[]): Promise<Result<{ created: number }>> {
  const user = await requireUser();
  const parsed = newTasksSchema.safeParse(tasks);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira as tarefas." };

  await prisma.task.createMany({
    data: parsed.data.map((t) => ({ userId: user.id, description: t.description, dueDate: t.date })),
  });
  revalidatePath("/", "layout");
  return { ok: true, data: { created: parsed.data.length } };
}

/** Pede à IA uma lista de tarefas a partir de um texto livre. Nada é salvo aqui. */
export async function draftTasksAction(request: string): Promise<Result<DraftTask[]>> {
  await requireUser();
  const text = request.trim();
  if (text.length < 3) return { ok: false, error: "Descreva o que precisa fazer." };
  if (text.length > 1000) return { ok: false, error: "O pedido pode ter até 1000 caracteres." };

  try {
    const drafts = await draftTasks(text);
    return drafts.length > 0 ? { ok: true, data: drafts } : { ok: false, error: "A IA não encontrou tarefas no pedido." };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "A IA não respondeu. Tente de novo." };
  }
}

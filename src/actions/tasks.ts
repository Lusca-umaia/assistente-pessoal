"use server";

import { revalidatePath } from "next/cache";
import { isDateKey } from "@/utils/date";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { mirrorLater } from "@/lib/notion/later";
import type { TaskFields } from "@/lib/tasks/proposal";
import { meetingTaskSchema, taskFieldsSchema } from "@/utils/validations/task-schema";
import * as store from "@/lib/tasks/store";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const NOT_FOUND = { ok: false, error: "Tarefa não encontrada." } as const;

/** Marca uma tarefa de reunião como concluída ou reabre. */
export async function setTaskDone(taskId: number, done: boolean) {
  const user = await requireUser();

  await prisma.task.updateMany({
    where: { id: taskId, userId: user.id },
    data: { done, completedAt: done ? new Date() : null },
  });

  revalidatePath("/", "layout");
}

/** Conclui ou reabre uma tarefa. Ao reabrir, `previous` é o status que ela tinha. */
export async function setTaskItemDoneAction(taskId: number, done: boolean, previous?: string): Promise<Result<null>> {
  const user = await requireUser();
  const result = await store.setTaskDone(user.id, taskId, done === true, typeof previous === "string" ? previous : null);
  if (!result) return NOT_FOUND;
  mirrorLater(user.id, result.trash);
  revalidatePath("/");
  return { ok: true, data: null };
}

/** Muda o dia da tarefa. Devolve o anterior, para desfazer. */
export async function moveTaskAction(taskId: number, date: string | null): Promise<Result<{ previous: string | null }>> {
  const user = await requireUser();
  if (date !== null && !isDateKey(date)) return { ok: false, error: "Data inválida." };
  const moved = await store.setTaskDate(user.id, taskId, date);
  if (!moved) return NOT_FOUND;
  mirrorLater(user.id);
  revalidatePath("/");
  return { ok: true, data: { previous: moved.previous } };
}

// --- Editar e excluir ---------------------------------------------------------------

/** Edita uma tarefa sua: nome, área, quando, prazo, prioridade, esforço, recorrência e duração. */
export async function updateTaskItemAction(taskId: number, fields: TaskFields): Promise<Result<null>> {
  const user = await requireUser();
  const parsed = taskFieldsSchema.safeParse(fields);
  if (!parsed.success) return { ok: false, error: "Algum campo está inválido. Confira e tente de novo." };
  try {
    const task = await store.updateTask(user.id, taskId, parsed.data);
    if (!task) return NOT_FOUND;
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Não foi possível salvar a tarefa." };
  }
  mirrorLater(user.id);
  revalidatePath("/");
  return { ok: true, data: null };
}

/** Exclui uma tarefa sua. Se ela tem página no Notion, a página vai para a lixeira de lá. */
export async function deleteTaskItemAction(taskId: number): Promise<Result<null>> {
  const user = await requireUser();
  const deleted = await store.deleteTask(user.id, taskId);
  if (!deleted) return NOT_FOUND;
  mirrorLater(user.id, deleted.notionPageId ? [deleted.notionPageId] : []);
  revalidatePath("/");
  return { ok: true, data: null };
}

/** Edita uma tarefa que veio de reunião: o texto e o dia. */
export async function updateMeetingTaskAction(taskId: number, values: { title: string; date: string | null }): Promise<Result<null>> {
  const user = await requireUser();
  const parsed = meetingTaskSchema.safeParse(values);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira a tarefa." };
  const { count } = await prisma.task.updateMany({
    where: { id: taskId, userId: user.id },
    data: { description: parsed.data.title, dueDate: parsed.data.date },
  });
  if (count === 0) return NOT_FOUND;
  revalidatePath("/");
  return { ok: true, data: null };
}

/**
 * Exclui uma tarefa que veio de reunião.
 * "Refazer resumo" da reunião recria as tarefas dela do zero.
 */
export async function deleteMeetingTaskAction(taskId: number): Promise<Result<null>> {
  const user = await requireUser();
  const { count } = await prisma.task.deleteMany({ where: { id: taskId, userId: user.id } });
  if (count === 0) return NOT_FOUND;
  revalidatePath("/");
  return { ok: true, data: null };
}

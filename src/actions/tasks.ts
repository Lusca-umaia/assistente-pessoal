"use server";

import { revalidatePath } from "next/cache";
import { isDateKey } from "@/lib/date";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { mirrorLater } from "@/services/notion/later";
import * as store from "@/services/tasks/store";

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
  const task = await store.setTaskDone(user.id, taskId, done === true, typeof previous === "string" ? previous : null);
  if (!task) return NOT_FOUND;
  mirrorLater(user.id);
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

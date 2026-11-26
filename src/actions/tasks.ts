"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

/** Marca uma tarefa como concluída ou reabre. */
export async function setTaskDone(taskId: number, done: boolean) {
  const user = await requireUser();

  await prisma.task.updateMany({
    where: { id: taskId, userId: user.id },
    data: { done, completedAt: done ? new Date() : null },
  });

  revalidatePath("/", "layout");
}

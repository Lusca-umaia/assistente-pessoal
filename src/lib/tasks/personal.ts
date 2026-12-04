import "server-only";
import type { PersonalTask } from "@/@types/dashboard";
import type { Task, TaskItem } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { effectiveRepeat } from "./repeat";

/** Tarefa criada aqui (ou vinda do Notion), no formato da tela. */
export const fromItem = (t: TaskItem): PersonalTask => ({
  key: `local-${t.id}`,
  id: t.id,
  source: "local",
  title: t.title,
  status: t.status,
  statusGroup: t.statusGroup as PersonalTask["statusGroup"],
  area: t.area,
  areaColor: t.areaColor,
  priority: t.priority,
  effort: t.effort,
  recurrence: t.recurrence,
  repeat: effectiveRepeat(t.repeat, t.recurrence, t.scheduledDate ?? t.dueDate),
  minutes: t.minutes,
  time: t.startTime,
  when: t.scheduledDate,
  date: t.scheduledDate ?? t.dueDate,
  dueDate: t.dueDate,
  url: t.url,
  completedAt: t.completedAt?.toISOString() ?? null,
});

/** Tarefa que veio de uma reunião, no formato da tela. */
export const fromMeeting = (t: Task & { meeting: { title: string } | null }): PersonalTask => ({
  key: `meeting-${t.id}`,
  id: t.id,
  source: "meeting",
  title: t.description,
  status: t.done ? "Feito" : "A fazer",
  statusGroup: t.done ? "done" : "todo",
  area: null,
  areaColor: null,
  priority: null,
  effort: null,
  recurrence: null,
  repeat: null,
  minutes: null,
  time: null,
  when: null,
  date: t.dueDate,
  dueDate: t.dueDate,
  url: null,
  completedAt: t.completedAt?.toISOString() ?? null,
});

/** Quantas concluídas a tela de Tarefas mostra, das mais recentes para trás. */
const DONE_LIMIT = 300;

/** As tarefas concluídas, suas e de reuniões, da mais recente para a mais antiga. */
export async function loadDoneTasks(userId: number): Promise<PersonalTask[]> {
  const [items, meetingTasks] = await Promise.all([
    prisma.taskItem.findMany({ where: { userId, statusGroup: "done" }, orderBy: { completedAt: "desc" }, take: DONE_LIMIT }),
    // As que viraram tarefa daqui aparecem pela tarefa, não duas vezes.
    prisma.task.findMany({
      where: { userId, done: true, taskItemId: null },
      include: { meeting: { select: { title: true } } },
      orderBy: { completedAt: "desc" },
      take: DONE_LIMIT,
    }),
  ]);
  return [...items.map(fromItem), ...meetingTasks.map(fromMeeting)]
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
    .slice(0, DONE_LIMIT);
}

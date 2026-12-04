import "server-only";
import type { TaskItem } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { addDays } from "./dates";
import { effectiveRepeat, nextOccurrence, occurrenceFrom } from "./repeat";

/**
 * As tarefas que repetem são tarefas normais, uma por ocorrência. O Jarvis cuida da
 * sequência:
 * - ao concluir uma, nasce a próxima, com os mesmos campos (horário, duração, área...);
 * - ao reabrir, a que tinha nascido dela some, se ninguém mexeu nela;
 * - a que passou do dia sem ser feita pula para a próxima ocorrência.
 * O que for criado ou mudado aqui vai para o Notion como qualquer tarefa (notionDirty).
 */

type Occurrence = Pick<TaskItem, "repeat" | "recurrence" | "scheduledDate" | "dueDate">;

const ruleOf = (t: Occurrence) => effectiveRepeat(t.repeat, t.recurrence, t.scheduledDate ?? t.dueDate);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** O dia da ocorrência: o "Quando" ou, sem ele, o prazo. */
const dayOf = (t: Occurrence) => t.scheduledDate ?? t.dueDate;

/** Os mesmos campos, noutro dia. O prazo anda junto com o dia. */
function moved(t: Occurrence, to: string) {
  const from = dayOf(t)!;
  if (!t.scheduledDate) return { dueDate: to };
  return { scheduledDate: to, dueDate: t.dueDate ? addDays(t.dueDate, daysBetween(from, to)) : null };
}

/** Outra ocorrência em aberto da mesma tarefa, nesse dia. */
const twinOn = (t: Pick<TaskItem, "id" | "userId" | "title">, date: string) =>
  prisma.taskItem.findFirst({
    where: { userId: t.userId, title: t.title, id: { not: t.id }, statusGroup: { not: "done" }, OR: [{ scheduledDate: date }, { scheduledDate: null, dueDate: date }] },
  });

/** Depois de concluir: a próxima ocorrência, se a tarefa repete. */
export async function spawnNext(task: TaskItem, today: string): Promise<TaskItem | null> {
  const rule = ruleOf(task);
  const from = dayOf(task);
  if (!rule || !from) return null;
  // Concluída atrasada: a próxima é a primeira depois de hoje.
  const next = from < today ? occurrenceFrom(rule, from, addDays(today, 1)) : nextOccurrence(rule, from);
  if (!next) return null;
  // Já existe (veio do Notion, ou foi criada à mão): fica a que existe.
  if (await twinOn(task, next)) return null;
  return prisma.taskItem.create({
    data: {
      userId: task.userId,
      title: task.title,
      status: "A fazer",
      statusGroup: "todo",
      area: task.area,
      areaColor: task.areaColor,
      priority: task.priority,
      effort: task.effort,
      recurrence: task.recurrence,
      repeat: rule,
      minutes: task.minutes,
      startTime: task.startTime,
      ...moved(task, next),
      notionDirty: true,
    },
  });
}

/**
 * Ao reabrir: tira a ocorrência que tinha nascido desta, se ainda está como nasceu.
 * Devolve a página do Notion dela, para ir para a lixeira de lá.
 */
export async function unspawn(task: TaskItem): Promise<string[]> {
  const rule = ruleOf(task);
  const from = dayOf(task);
  if (!rule || !from || !task.completedAt) return [];
  const born = await prisma.taskItem.findFirst({
    where: {
      userId: task.userId,
      title: task.title,
      id: { not: task.id },
      repeat: rule,
      statusGroup: "todo",
      createdAt: { gte: new Date(task.completedAt.getTime() - 1000) },
      OR: [{ scheduledDate: { gt: from } }, { scheduledDate: null, dueDate: { gt: from } }],
    },
    orderBy: { createdAt: "desc" },
  });
  // Mexida depois de nascer: é da pessoa agora. (A ida ao Notion também muda a linha, então compara os campos.)
  const untouched = born && (["area", "priority", "effort", "minutes", "startTime"] as const).every((f) => born[f] === task[f]);
  if (!born || !untouched) return [];
  await prisma.taskItem.delete({ where: { id: born.id } });
  return born.notionPageId ? [born.notionPageId] : [];
}

/**
 * As que passaram do dia sem ser feitas pulam para a próxima ocorrência, a partir de
 * hoje. Se essa ocorrência já existe, a atrasada sai. Devolve as páginas do Notion
 * que saíram, para a lixeira de lá.
 */
export async function rollForward(userId: number, today: string): Promise<string[]> {
  const stale = await prisma.taskItem.findMany({
    where: {
      userId,
      statusGroup: { not: "done" },
      OR: [{ repeat: { not: null } }, { recurrence: { not: null } }],
      AND: [{ OR: [{ scheduledDate: { lt: today } }, { scheduledDate: null, dueDate: { lt: today } }] }],
    },
  });
  const trash: string[] = [];
  for (const task of stale) {
    const rule = ruleOf(task);
    const from = dayOf(task);
    const to = rule && from ? occurrenceFrom(rule, from, today) : null;
    if (!rule || !to) continue;
    const twin = await twinOn(task, to);
    if (twin) {
      // A de hoje já existe: fica ela, com o que só existe aqui.
      if (!twin.repeat || (!twin.startTime && task.startTime) || (!twin.minutes && task.minutes)) {
        await prisma.taskItem.update({
          where: { id: twin.id },
          data: { repeat: twin.repeat ?? rule, startTime: twin.startTime ?? task.startTime, minutes: twin.minutes ?? task.minutes },
        });
      }
      await prisma.taskItem.deleteMany({ where: { id: task.id } });
      if (task.notionPageId) trash.push(task.notionPageId);
      continue;
    }
    await prisma.taskItem.updateMany({
      where: { id: task.id, updatedAt: task.updatedAt },
      data: { ...moved(task, to), repeat: task.repeat ?? rule, notionDirty: true },
    });
  }
  return trash;
}

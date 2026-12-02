"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { addArea, countInArea, moveFromArea, removeArea } from "@/services/notion/areas";
import { getNotionConfig, type NotionConfig } from "@/services/notion/client";
import { mirrorLater } from "@/services/notion/later";
import { AREA_COLORS, areaNameSchema, areaOrderSchema, sameName } from "@/services/tasks/areas";
import { forgetNotionOptions } from "@/services/tasks/options";

/**
 * As áreas moram aqui. Com o Notion conectado, a mesma mudança é feita na base
 * de lá; se ela falhar, a daqui vale assim mesmo e o aviso volta em `warning`.
 */

type Result<T> = { ok: true; data: T; warning?: string } | { ok: false; error: string };

/** Quantas tarefas mudam de área por chamada no Notion: o bastante para andar sem estourar o tempo. */
const BATCH = 15;

const existingName = z.string().min(1).max(100);

async function run<T>(job: (userId: number) => Promise<T>): Promise<Result<T>> {
  const user = await requireUser();
  try {
    return { ok: true, data: await job(user.id) };
  } catch (error) {
    if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Dados inválidos." };
    return { ok: false, error: error instanceof Error ? error.message : "Não foi possível gravar a área." };
  }
}

/** A mesma mudança no Notion, se conectado. Devolve o erro de lá, sem desfazer a daqui. */
async function inNotion(userId: number, job: (config: NotionConfig) => Promise<unknown>) {
  const config = await getNotionConfig(userId);
  if (!config) return undefined;
  try {
    await job(config);
    forgetNotionOptions(userId, config.databaseId);
    return undefined;
  } catch (error) {
    return `Mudou aqui, mas não no Notion: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Cria a área. Devolve o nome como ficou. */
export async function addAreaAction(input: { name: string; color: string }): Promise<Result<string>> {
  const user = await requireUser();
  const parsed = z.object({ name: areaNameSchema, color: z.enum(AREA_COLORS) }).safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { name, color } = parsed.data;

  const areas = await prisma.area.findMany({ where: { userId: user.id }, select: { name: true } });
  const existing = areas.find((a) => sameName(a.name, name));
  if (existing) return { ok: false, error: `A área ${existing.name} já existe.` };

  await prisma.area.create({ data: { userId: user.id, name, color } });
  const warning = await inNotion(user.id, (config) => addArea(config, name, color));
  revalidatePath("/", "layout");
  return { ok: true, data: name, warning };
}

/** Quantas tarefas a área tem. Com o Notion, conta também as antigas que só estão lá. */
export async function countAreaAction(name: string) {
  return run(async (userId) => {
    const area = existingName.parse(name);
    const here = await prisma.taskItem.count({ where: { userId, area } });
    const config = await getNotionConfig(userId);
    const there = config ? await countInArea(config, area).catch(() => 0) : 0;
    return Math.max(here, there);
  });
}

/**
 * Passa as tarefas para outra área. Aqui vão todas de uma vez; no Notion, um lote
 * por chamada, e a tela chama de novo até `left` chegar a zero.
 */
export async function moveAreaAction(from: string, to: string): Promise<Result<{ moved: number; left: number }>> {
  return run(async (userId) => {
    const move = { from: existingName.parse(from), to: existingName.parse(to), batch: BATCH };
    const target = await prisma.area.findUnique({ where: { userId_name: { userId, name: move.to } } });
    if (!target) throw new Error(`A área ${move.to} não existe mais.`);

    const here = await prisma.taskItem.updateMany({
      where: { userId, area: move.from },
      data: { area: move.to, areaColor: target.color, notionDirty: true },
    });
    const config = await getNotionConfig(userId);
    if (!config) {
      revalidatePath("/", "layout");
      return { moved: here.count, left: 0 };
    }
    // As que acabaram de mudar aqui vão pela sincronização; as antigas, só do Notion, vão por lote.
    const there = await moveFromArea(config, move, (notionPageId) =>
      prisma.taskItem.updateMany({ where: { userId, notionPageId }, data: { area: move.to, areaColor: target.color } }),
    );
    if (there.left === 0) {
      mirrorLater(userId);
      revalidatePath("/", "layout");
    }
    return { moved: here.count + there.moved, left: there.left };
  });
}

/** Apaga a área. `keepTasks`: as tarefas que estiverem nela ficam sem área. */
export async function removeAreaAction(name: string, keepTasks: boolean): Promise<Result<null>> {
  const user = await requireUser();
  const parsed = existingName.safeParse(name);
  if (!parsed.success) return { ok: false, error: "Área inválida." };
  const area = parsed.data;
  const userId = user.id;

  const areas = await prisma.area.findMany({ where: { userId }, select: { name: true } });
  if (!areas.some((a) => a.name === area)) return { ok: false, error: `A área ${area} não existe mais.` };
  if (areas.length === 1) return { ok: false, error: "É a única área. Crie outra antes de apagar esta." };
  if (keepTasks !== true && (await prisma.taskItem.count({ where: { userId, area } })) > 0) {
    return { ok: false, error: "Ainda há tarefas nesta área. Escolha para onde elas vão." };
  }

  const warning = await inNotion(userId, (config) => removeArea(config, area, true));
  await prisma.$transaction([
    prisma.area.delete({ where: { userId_name: { userId, name: area } } }),
    prisma.taskItem.updateMany({ where: { userId, area }, data: { area: null, areaColor: null, notionDirty: true } }),
  ]);
  const { areaOrder } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { areaOrder: true } });
  const order = areaOrderSchema.safeParse(areaOrder);
  if (order.success) await prisma.user.update({ where: { id: userId }, data: { areaOrder: order.data.filter((n) => n !== area) } });
  mirrorLater(userId);
  revalidatePath("/", "layout");
  return { ok: true, data: null, warning };
}

/** Guarda a ordem de importância das áreas. Fica só aqui: o Notion não tem isso. */
export async function saveAreaOrderAction(names: string[]): Promise<Result<null>> {
  const user = await requireUser();
  const order = areaOrderSchema.safeParse(names);
  if (!order.success) return { ok: false, error: "Ordem inválida." };
  await prisma.user.update({ where: { id: user.id }, data: { areaOrder: [...new Set(order.data)] } });
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

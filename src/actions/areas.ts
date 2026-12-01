"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { addArea, countInArea, moveFromArea, removeArea } from "@/services/notion/areas";
import { getNotionConfig, type NotionConfig } from "@/services/notion/client";
import { setTaskOptions } from "@/services/notion/options";
import { AREA_COLORS, areaNameSchema } from "@/services/tasks/areas";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Quantas tarefas mudam de área por chamada: o bastante para andar sem estourar o tempo. */
const BATCH = 15;

const existingName = z.string().min(1).max(100);

async function run<T>(job: (userId: number, config: NotionConfig) => Promise<T>): Promise<Result<T>> {
  const user = await requireUser();
  try {
    const config = await getNotionConfig(user.id);
    if (!config) return { ok: false, error: "O Notion está desconectado. Conecte em Ajustes." };
    return { ok: true, data: await job(user.id, config) };
  } catch (error) {
    if (error instanceof z.ZodError) return { ok: false, error: error.issues[0]?.message ?? "Dados inválidos." };
    return { ok: false, error: error instanceof Error ? error.message : "Não foi possível gravar no Notion." };
  }
}

/** Cria a área na base. Devolve o nome como ficou. */
export async function addAreaAction(input: { name: string; color: string }) {
  return run(async (userId, config) => {
    const name = areaNameSchema.parse(input.name);
    const color = z.enum(AREA_COLORS).parse(input.color);
    setTaskOptions(userId, config, await addArea(config, name, color));
    revalidatePath("/", "layout");
    return name;
  });
}

/** Quantas tarefas a área tem em toda a base. */
export async function countAreaAction(name: string) {
  return run((_, config) => countInArea(config, existingName.parse(name)));
}

/** Passa um lote de tarefas para outra área. Chamada de novo até não faltar nenhuma. */
export async function moveAreaAction(from: string, to: string) {
  return run(async (userId, config) => {
    const move = { from: existingName.parse(from), to: existingName.parse(to), batch: BATCH };
    return moveFromArea(config, move, (notionPageId, areaColor) =>
      prisma.notionTask.updateMany({ where: { userId, notionPageId }, data: { area: move.to, areaColor } }),
    );
  });
}

/** Apaga a área. `keepTasks`: as tarefas que estiverem nela ficam sem área. */
export async function removeAreaAction(name: string, keepTasks: boolean) {
  return run(async (userId, config) => {
    const area = existingName.parse(name);
    setTaskOptions(userId, config, await removeArea(config, area, keepTasks === true));
    await prisma.notionTask.updateMany({ where: { userId, area }, data: { area: null, areaColor: null } });
    revalidatePath("/", "layout");
    return null;
  });
}

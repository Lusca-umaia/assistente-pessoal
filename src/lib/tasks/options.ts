import { cachedQuery, forgetQuery } from "@/lib/query-client";
import { withTimeout } from "@/utils/promise";
import { prisma } from "@/lib/prisma";
import { getNotionConfig } from "@/lib/notion/config";
import { fetchTaskOptions } from "@/lib/notion/tasks";
import type { AreaColor } from "./areas";
import type { TaskOptions } from "./proposal";

/** Sem o Notion, as opções de sempre. Com ele, as da base, para os nomes baterem. */
const DEFAULT_LISTS = {
  priorities: ["Alta", "Média", "Baixa"],
  efforts: ["Profundo", "Médio", "Raso"],
  recurrences: ["Única", "Diária", "Semanal", "Mensal"],
};

/** Para quem começa sem o Notion: dá para renomear e apagar depois. */
const STARTING_AREAS: { name: string; color: AreaColor }[] = [
  { name: "Trabalho", color: "blue" },
  { name: "Estudos", color: "purple" },
  { name: "Pessoal", color: "green" },
  { name: "Casa", color: "orange" },
];

const TTL_MS = 15 * 60_000;
const WAIT_MS = 4000;
const keyOf = (userId: number, databaseId: string) => ["opcoes", userId, databaseId];

async function lists(userId: number) {
  const config = await getNotionConfig(userId);
  if (!config) return DEFAULT_LISTS;
  const notion = await withTimeout(cachedQuery(keyOf(userId, config.databaseId), TTL_MS, () => fetchTaskOptions(config)), WAIT_MS, null);
  return {
    priorities: notion?.priorities.length ? notion.priorities : DEFAULT_LISTS.priorities,
    efforts: notion?.efforts.length ? notion.efforts : DEFAULT_LISTS.efforts,
    recurrences: notion?.recurrences.length ? notion.recurrences : DEFAULT_LISTS.recurrences,
  };
}

/** As áreas guardadas aqui, na ordem em que foram criadas. */
export async function listAreas(userId: number) {
  const areas = await prisma.area.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { name: "asc" }] });
  if (areas.length > 0) return areas.map(({ name, color }) => ({ name, color }));
  // Com o Notion, as áreas chegam da base na sincronização.
  if (await getNotionConfig(userId)) return [];
  await prisma.area.createMany({ data: STARTING_AREAS.map((a) => ({ userId, ...a })) });
  return STARTING_AREAS.map(({ name, color }) => ({ name, color: color as string }));
}

/** Áreas, prioridades e as demais opções para criar e mudar tarefas. */
export async function getTaskOptions(userId: number): Promise<TaskOptions> {
  const [areas, rest] = await Promise.all([listAreas(userId), lists(userId)]);
  return { areas, ...rest };
}

/** Esquece as opções do Notion guardadas, para a próxima leitura buscar de novo. */
export const forgetNotionOptions = (userId: number, databaseId: string) => forgetQuery(keyOf(userId, databaseId));

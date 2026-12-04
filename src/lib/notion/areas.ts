import type { TaskOptions } from "@/lib/tasks/proposal";
import { sameName } from "@/lib/tasks/areas";
import { notionFetch } from "@/services/notion/client";
import { type NotionConfig } from "@/lib/notion/config";
import { areaOptions, type DatabaseSchema, detectMapping, fetchSchema, type Option, type TaskMapping } from "./schema";
import { optionsOf } from "./tasks";

type AreaProperty = NonNullable<TaskMapping["area"]>;

interface AreaPage {
  id: string;
  archived?: boolean;
  in_trash?: boolean;
  properties: Record<string, { multi_select?: { name: string }[] }>;
}

async function load(config: NotionConfig) {
  const schema = await fetchSchema(config);
  const { area } = detectMapping(schema);
  if (!area) throw new Error("A base do Notion não tem uma propriedade de área.");
  return { schema, area, options: areaOptions(schema, area) };
}

/** Troca a lista de opções. O Notion apaga as que não forem enviadas, então vai sempre a lista inteira. */
async function saveOptions({ token, databaseId }: NotionConfig, area: AreaProperty, options: Partial<Option>[]): Promise<DatabaseSchema> {
  return notionFetch<DatabaseSchema>(token, `/databases/${databaseId}`, {
    method: "PATCH",
    body: { properties: { [area.name]: { [area.type]: { options } } } },
  });
}

export async function addArea(config: NotionConfig, name: string, color: string): Promise<TaskOptions> {
  const { area, options } = await load(config);
  const existing = options.find((o) => sameName(o.name, name));
  if (existing) throw new Error(`A área ${existing.name} já existe.`);

  const saved = await saveOptions(config, area, [...options, { name, color }]);
  if (!areaOptions(saved, area).some((o) => o.name === name)) throw new Error("O Notion não criou a área. Crie por lá e sincronize.");
  return optionsOf(saved);
}

/** Garante a opção na base, com a cor daqui. Não faz nada se ela já existe. */
export async function ensureArea(config: NotionConfig, name: string, color: string): Promise<TaskOptions> {
  const { schema, area, options } = await load(config);
  if (options.some((o) => sameName(o.name, name))) return optionsOf(schema);
  return optionsOf(await saveOptions(config, area, [...options, { name, color }]));
}

const MAX_PAGES = 10;

/** As tarefas da área em toda a base, inclusive as concluídas há tempos, que não ficam copiadas aqui. */
async function pagesIn({ token, databaseId }: NotionConfig, area: AreaProperty, name: string) {
  const filter = { property: area.name, [area.type]: area.type === "select" ? { equals: name } : { contains: name } };
  const pages: AreaPage[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const result: { results: AreaPage[]; has_more: boolean; next_cursor: string | null } = await notionFetch(token, `/databases/${databaseId}/query`, {
      method: "POST",
      body: { page_size: 100, filter, ...(cursor && { start_cursor: cursor }) },
    });
    pages.push(...result.results.filter((p) => !p.archived && !p.in_trash));
    if (!result.has_more || !result.next_cursor) break;
    cursor = result.next_cursor;
  }
  return pages;
}

export async function countInArea(config: NotionConfig, name: string) {
  const { area } = await load(config);
  return (await pagesIn(config, area, name)).length;
}

/**
 * Passa parte das tarefas para outra área, uma por vez para respeitar o limite do Notion.
 * `onMoved` roda a cada uma, para o que já mudou não se perder se a próxima falhar.
 */
export async function moveFromArea(
  config: NotionConfig,
  move: { from: string; to: string; batch: number },
  onMoved: (pageId: string, color: string) => Promise<unknown>,
) {
  const { from, to, batch } = move;
  const { area, options } = await load(config);
  const target = options.find((o) => o.name === to);
  if (!target) throw new Error(`A área ${to} não existe mais.`);

  const pages = await pagesIn(config, area, from);
  const chosen = pages.slice(0, batch);
  for (const page of chosen) {
    const others = (page.properties[area.name]?.multi_select ?? []).map((o) => o.name).filter((n) => n !== from && n !== to);
    const value = area.type === "select" ? { select: { name: to } } : { multi_select: [...others, to].map((name) => ({ name })) };
    await notionFetch(config.token, `/pages/${page.id}`, { method: "PATCH", body: { properties: { [area.name]: value } } });
    await onMoved(page.id, target.color);
  }
  return { moved: chosen.length, left: pages.length - chosen.length };
}

/** Apaga a opção. Com tarefas dentro, só se for para deixá-las sem área. */
export async function removeArea(config: NotionConfig, name: string, keepTasks: boolean): Promise<TaskOptions> {
  const { area, options } = await load(config);
  if (!options.some((o) => o.name === name)) throw new Error(`A área ${name} não existe mais.`);
  if (options.length === 1) throw new Error("É a única área da base. Crie outra antes de apagar esta.");
  if (!keepTasks && (await pagesIn(config, area, name)).length > 0) throw new Error("Ainda há tarefas nesta área. Escolha para onde elas vão.");

  const saved = await saveOptions(config, area, options.filter((o) => o.name !== name));
  if (areaOptions(saved, area).some((o) => o.name === name)) throw new Error("O Notion não deixou apagar a área. Apague por lá e sincronize.");
  return optionsOf(saved);
}

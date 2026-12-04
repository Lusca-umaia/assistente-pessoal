import { toDateKey } from "@/utils/date";
import type { TaskOptions } from "@/lib/tasks/proposal";
import { NotionError, notionFetch } from "@/services/notion/client";
import { type NotionConfig } from "@/lib/notion/config";
import { areaOptions, type DatabaseSchema, detectMapping, fetchSchema, groupForName, type StatusGroup, type TaskMapping } from "./schema";

interface PropertyValue {
  type: string;
  title?: { plain_text: string }[];
  status?: { name: string; color: string } | null;
  select?: { name: string; color: string } | null;
  multi_select?: { name: string; color: string }[];
  checkbox?: boolean;
  date?: { start: string; end: string | null } | null;
}

export interface Page {
  id: string;
  url: string;
  last_edited_time: string;
  archived?: boolean;
  in_trash?: boolean;
  properties: Record<string, PropertyValue>;
}

interface QueryResult {
  results: Page[];
  has_more: boolean;
  next_cursor: string | null;
}

/** Tarefa do Notion já no formato da aplicação. */
export interface NotionTaskData {
  notionPageId: string;
  title: string;
  status: string | null;
  statusGroup: StatusGroup;
  area: string | null;
  areaColor: string | null;
  priority: string | null;
  effort: string | null;
  recurrence: string | null;
  scheduledDate: string | null;
  dueDate: string | null;
  url: string;
  notionEditedAt: Date;
}

/** "2026-11-28" ou "2026-11-28T10:00:00-03:00" → "2026-11-28" no fuso configurado. */
const dateKey = (value: string | undefined | null) =>
  !value ? null : value.length === 10 ? value : toDateKey(value);

export function toTask(page: Page, m: TaskMapping): NotionTaskData {
  const p = page.properties;
  const statusValue = m.status ? p[m.status.name] : undefined;

  let status: string | null = null;
  let statusGroup: StatusGroup = "todo";
  if (statusValue?.type === "checkbox") {
    status = statusValue.checkbox ? "Feito" : "A fazer";
    statusGroup = statusValue.checkbox ? "done" : "todo";
  } else {
    status = statusValue?.status?.name ?? statusValue?.select?.name ?? null;
    if (status) statusGroup = m.groupOf[status] ?? groupForName(status);
  }

  const areaValue = m.area ? p[m.area.name] : undefined;
  const areaOption = areaValue?.select ?? areaValue?.multi_select?.[0] ?? null;
  const selectName = (name: string | null) => {
    const v = name ? p[name] : undefined;
    return v?.select?.name ?? v?.status?.name ?? null;
  };

  return {
    notionPageId: page.id,
    title: (p[m.title]?.title ?? []).map((t) => t.plain_text).join("").trim() || "Sem título",
    status,
    statusGroup,
    area: areaOption?.name ?? null,
    areaColor: areaOption?.color ?? null,
    priority: selectName(m.priority),
    effort: selectName(m.effort),
    recurrence: selectName(m.recurrence),
    scheduledDate: m.scheduled ? dateKey(p[m.scheduled]?.date?.start) : null,
    dueDate: m.due ? dateKey(p[m.due]?.date?.start) : null,
    url: page.url,
    notionEditedAt: new Date(page.last_edited_time),
  };
}

/** Filtro: tudo o que está em aberto + o que foi editado na última semana. */
function buildFilter(m: TaskMapping) {
  const recent = { timestamp: "last_edited_time", last_edited_time: { past_week: {} } };
  if (!m.status) return undefined;

  if (m.status.type === "checkbox") {
    return { or: [{ property: m.status.name, checkbox: { equals: false } }, recent] };
  }

  const doneNames = Object.entries(m.groupOf)
    .filter(([, g]) => g === "done")
    .map(([name]) => name);
  if (doneNames.length === 0) return undefined;

  const open = { and: doneNames.map((name) => ({ property: m.status!.name, [m.status!.type]: { does_not_equal: name } })) };
  return { or: [open, recent] };
}

const MAX_PAGES = 10;

/** Lê a base inteira (em aberto + concluídas recentes). */
export async function fetchNotionTasks({ token, databaseId }: NotionConfig, known?: TaskMapping) {
  const mapping = known ?? detectMapping(await fetchSchema({ token, databaseId }));
  const filter = buildFilter(mapping);

  const tasks: NotionTaskData[] = [];
  let cursor: string | null = null;

  for (let i = 0; i < MAX_PAGES; i++) {
    const result: QueryResult = await notionFetch<QueryResult>(token, `/databases/${databaseId}/query`, {
      method: "POST",
      body: { page_size: 100, ...(cursor && { start_cursor: cursor }), ...(filter && { filter }) },
    });

    for (const page of result.results) {
      if (!page.archived && !page.in_trash) tasks.push(toTask(page, mapping));
    }

    if (!result.has_more || !result.next_cursor) break;
    cursor = result.next_cursor;
  }

  return { tasks, mapping };
}

/**
 * Uma página só. "archived": a pessoa apagou ou arquivou lá. "missing": o Notion
 * não acha a página (apagada da lixeira, ou sem acesso), e não dá para saber qual.
 */
export async function fetchNotionPage({ token }: NotionConfig, mapping: TaskMapping, pageId: string): Promise<NotionTaskData | "archived" | "missing"> {
  try {
    const page = await notionFetch<Page>(token, `/pages/${pageId}`);
    return page.archived || page.in_trash ? "archived" : toTask(page, mapping);
  } catch (error) {
    if (error instanceof NotionError && error.status === 404) return "missing";
    throw error;
  }
}

/** As opções de cada campo, do jeito que estão na base. */
export function optionsOf(schema: DatabaseSchema): TaskOptions {
  const m = detectMapping(schema);
  const list = (name: string | null) => (name ? (schema.properties[name]?.select?.options ?? []) : []);
  const areas = m.area ? areaOptions(schema, m.area) : [];
  return {
    areas: areas.map(({ name, color }) => ({ name, color })),
    priorities: list(m.priority).map((o) => o.name),
    efforts: list(m.effort).map((o) => o.name),
    recurrences: list(m.recurrence).map((o) => o.name),
  };
}

export async function fetchTaskOptions({ token, databaseId }: NotionConfig): Promise<TaskOptions> {
  return optionsOf(await fetchSchema({ token, databaseId }));
}

/** Manda para a lixeira do Notion, de onde dá para recuperar. */
export async function trashNotionTask({ token }: NotionConfig, pageId: string) {
  await notionFetch(token, `/pages/${pageId}`, { method: "PATCH", body: { archived: true } });
}

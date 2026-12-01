import { toDateKey } from "@/lib/date";
import type { TaskFields, TaskOptions } from "@/services/tasks/proposal";
import { type NotionConfig, notionFetch } from "./client";
import { type DatabaseSchema, detectMapping, fetchSchema, groupForName, type Option, type StatusGroup, type TaskMapping } from "./schema";

interface PropertyValue {
  type: string;
  title?: { plain_text: string }[];
  status?: { name: string; color: string } | null;
  select?: { name: string; color: string } | null;
  multi_select?: { name: string; color: string }[];
  checkbox?: boolean;
  date?: { start: string; end: string | null } | null;
}

interface Page {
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

function toTask(page: Page, m: TaskMapping): NotionTaskData {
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
export async function fetchNotionTasks({ token, databaseId }: NotionConfig) {
  const schema = await fetchSchema({ token, databaseId });
  const mapping = detectMapping(schema);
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

/** Marca a tarefa como feita (ou reabre, de preferência com o status que tinha) direto no Notion. */
export async function setNotionTaskDone({ token, databaseId }: NotionConfig, pageId: string, done: boolean, previous?: string) {
  const schema = await fetchSchema({ token, databaseId });
  const m = detectMapping(schema);
  if (!m.status) throw new Error("A base do Notion não tem uma propriedade de status ou checkbox.");

  let value: unknown;
  let name: string;
  if (m.status.type === "checkbox") {
    value = { checkbox: done };
    name = done ? "Feito" : "A fazer";
  } else {
    const restored = previous && m.groupOf[previous] && m.groupOf[previous] !== "done" ? previous : null;
    const option = done ? m.statusOptions.done : (restored ?? m.statusOptions.todo);
    if (!option) throw new Error(`Não achei uma opção de status para "${done ? "concluído" : "a fazer"}".`);
    value = { [m.status.type]: { name: option } };
    name = option;
  }

  await notionFetch(token, `/pages/${pageId}`, { method: "PATCH", body: { properties: { [m.status.name]: value } } });
  return { status: name, statusGroup: done ? ("done" as const) : (m.groupOf[name] ?? "todo") };
}

/** Muda o dia em que a tarefa será feita ("Quando"). Null limpa a data. */
export async function setNotionTaskDate({ token, databaseId }: NotionConfig, pageId: string, date: string | null) {
  const schema = await fetchSchema({ token, databaseId });
  const { scheduled } = detectMapping(schema);
  if (!scheduled) throw new Error('A base do Notion não tem uma data do tipo "Quando" para remarcar a tarefa.');

  await notionFetch(token, `/pages/${pageId}`, {
    method: "PATCH",
    body: { properties: { [scheduled]: { date: date === null ? null : { start: date } } } },
  });
}

/** As opções de cada campo, do jeito que estão na base. */
function optionsOf(schema: DatabaseSchema): TaskOptions {
  const m = detectMapping(schema);
  const list = (name: string | null | undefined) => (name ? (schema.properties[name]?.select?.options ?? []) : []);
  const area = m.area && schema.properties[m.area.name];
  const areas = (area as { multi_select?: { options: Option[] } } | null)?.multi_select?.options ?? list(m.area?.name);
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

/**
 * Cria a tarefa no formato da base. Só preenche o que foi informado, e recusa
 * opção que não existe: o Notion criaria uma nova em silêncio.
 */
export async function createNotionTask({ token, databaseId }: NotionConfig, fields: TaskFields): Promise<NotionTaskData> {
  const schema = await fetchSchema({ token, databaseId });
  const m = detectMapping(schema);
  const options = optionsOf(schema);
  const check = (label: string, value: string | null, allowed: string[]) => {
    if (value !== null && !allowed.includes(value)) throw new Error(`"${value}" não existe em ${label} na sua base.`);
  };
  check("Área", fields.area, options.areas.map((a) => a.name));
  check("Prioridade", fields.priority, options.priorities);
  check("Esforço", fields.effort, options.efforts);
  check("Recorrência", fields.recurrence, options.recurrences);
  if (fields.when && !m.scheduled) throw new Error('A base não tem uma data do tipo "Quando".');
  if (fields.due && !m.due) throw new Error('A base não tem uma data do tipo "Prazo".');

  const properties: Record<string, unknown> = { [m.title]: { title: [{ text: { content: fields.title } }] } };
  const select = (name: string | null, value: string | null) => {
    if (name && value) properties[name] = { select: { name: value } };
  };
  if (m.area && fields.area) {
    properties[m.area.name] = m.area.type === "multi_select" ? { multi_select: [{ name: fields.area }] } : { select: { name: fields.area } };
  }
  select(m.priority, fields.priority);
  select(m.effort, fields.effort);
  select(m.recurrence, fields.recurrence);
  if (m.scheduled && fields.when) properties[m.scheduled] = { date: { start: fields.when } };
  if (m.due && fields.due) properties[m.due] = { date: { start: fields.due } };
  // O status do tipo "status" já nasce no padrão da base; os outros precisam ser ditos.
  if (m.status?.type === "select" && m.statusOptions.todo) properties[m.status.name] = { select: { name: m.statusOptions.todo } };

  const page = await notionFetch<Page>(token, "/pages", { method: "POST", body: { parent: { database_id: databaseId }, properties } });
  return toTask(page, m);
}

/** Manda para a lixeira do Notion, de onde dá para recuperar. */
export async function trashNotionTask({ token }: NotionConfig, pageId: string) {
  await notionFetch(token, `/pages/${pageId}`, { method: "PATCH", body: { archived: true } });
}

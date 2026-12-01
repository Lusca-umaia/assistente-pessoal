import { toDateKey } from "@/lib/date";
import { env } from "@/lib/env";
import type { TaskFields, TaskOptions } from "@/services/tasks/proposal";
import { type NotionConfig, notionFetch } from "./client";

// --- Tipos (somente o que usamos da API) -------------------------------------

interface Option {
  id: string;
  name: string;
  color: string;
}

interface PropertySchema {
  id: string;
  name: string;
  type: string;
  status?: { options: Option[]; groups: { name: string; option_ids: string[] }[] };
  select?: { options: Option[] };
}

interface DatabaseSchema {
  id: string;
  url: string;
  title: { plain_text: string }[];
  properties: Record<string, PropertySchema>;
}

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

export type StatusGroup = "todo" | "doing" | "done";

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

/** Onde cada informação está na base, detectado pelo tipo e pelo nome. */
export interface TaskMapping {
  title: string;
  status: { name: string; type: "status" | "select" | "checkbox" } | null;
  /** Opção de status para cada grupo (usada ao marcar/desmarcar). */
  statusOptions: Partial<Record<StatusGroup, string>>;
  /** Grupo de cada opção de status. */
  groupOf: Record<string, StatusGroup>;
  scheduled: string | null;
  due: string | null;
  area: { name: string; type: "select" | "multi_select" } | null;
  priority: string | null;
  effort: string | null;
  recurrence: string | null;
}

// --- Detecção das propriedades ----------------------------------------------

const DONE = /complete|conclu|feito|done|finaliz|entregue/i;
const DOING = /progress|andamento|fazendo|doing|iniciad/i;

function pick(props: PropertySchema[], override: string | null, types: string[], name?: RegExp) {
  if (override) return props.find((p) => p.name === override && types.includes(p.type)) ?? null;
  const ofType = props.filter((p) => types.includes(p.type));
  return (name && ofType.find((p) => name.test(p.name))) || null;
}

function groupForName(name: string): StatusGroup {
  if (DONE.test(name)) return "done";
  if (DOING.test(name)) return "doing";
  return "todo";
}

export function detectMapping(schema: DatabaseSchema): TaskMapping {
  const props = Object.values(schema.properties);
  const o = env.notion.props;

  const title = props.find((p) => p.type === "title")!;
  const status =
    pick(props, o.status, ["status", "select", "checkbox"], /status|situa|estado|feito|conclu|done/i) ??
    props.find((p) => p.type === "status") ??
    null;

  const dates = props.filter((p) => p.type === "date");
  const scheduled = pick(props, o.scheduled, ["date"], /quando|agend|fazer em|do date|scheduled|dia/i);
  const due =
    pick(props, o.due, ["date"], /prazo|due|deadline|entrega|vencimento|limite/i) ??
    (dates.length === 1 && !scheduled ? dates[0] : null);

  const area = pick(props, o.area, ["select", "multi_select"], /área|area|categoria|category|contexto|frente|tipo|projeto/i);
  const priority = pick(props, o.priority, ["select", "status"], /prioridade|priority/i);
  const effort = pick(props, o.effort, ["select"], /esforço|esforco|effort|energia/i);
  const recurrence = pick(props, o.recurrence, ["select"], /recorr|repeti|frequ|recurr/i);

  // Grupos do status: no tipo "status" vêm do próprio Notion; no "select", pelo nome.
  const groupOf: Record<string, StatusGroup> = {};
  const statusOptions: Partial<Record<StatusGroup, string>> = {};
  if (status?.type === "status" && status.status) {
    for (const group of status.status.groups) {
      const g = groupForName(group.name);
      for (const id of group.option_ids) {
        const option = status.status.options.find((op) => op.id === id);
        if (!option) continue;
        groupOf[option.name] = g;
        statusOptions[g] ??= option.name;
      }
    }
  } else if (status?.type === "select" && status.select) {
    for (const option of status.select.options) {
      const g = groupForName(option.name);
      groupOf[option.name] = g;
      statusOptions[g] ??= option.name;
    }
  }

  return {
    title: o.title ?? title.name,
    status: status ? { name: status.name, type: status.type as "status" | "select" | "checkbox" } : null,
    statusOptions,
    groupOf,
    scheduled: scheduled?.name ?? null,
    due: due?.name ?? null,
    area: area ? { name: area.name, type: area.type as "select" | "multi_select" } : null,
    priority: priority?.name ?? null,
    effort: effort?.name ?? null,
    recurrence: recurrence?.name ?? null,
  };
}

// --- Leitura -----------------------------------------------------------------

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
  const schema = await notionFetch<DatabaseSchema>(token, `/databases/${databaseId}`);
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

// --- Escrita -----------------------------------------------------------------

/** Marca a tarefa como feita (ou reabre, de preferência com o status que tinha) direto no Notion. */
export async function setNotionTaskDone({ token, databaseId }: NotionConfig, pageId: string, done: boolean, previous?: string) {
  const schema = await notionFetch<DatabaseSchema>(token, `/databases/${databaseId}`);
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
  const schema = await notionFetch<DatabaseSchema>(token, `/databases/${databaseId}`);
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
  return optionsOf(await notionFetch<DatabaseSchema>(token, `/databases/${databaseId}`));
}

/**
 * Cria a tarefa no formato da base. Só preenche o que foi informado, e recusa
 * opção que não existe: o Notion criaria uma nova em silêncio.
 */
export async function createNotionTask({ token, databaseId }: NotionConfig, fields: TaskFields): Promise<NotionTaskData> {
  const schema = await notionFetch<DatabaseSchema>(token, `/databases/${databaseId}`);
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

// --- Conexão pela interface ---------------------------------------------------

const plain = (rich: { plain_text: string }[] | undefined) => (rich ?? []).map((t) => t.plain_text).join("").trim();

/** Bases que a integração enxerga (as que foram compartilhadas com ela). */
export async function listNotionDatabases(token: string) {
  const result = await notionFetch<{ results: DatabaseSchema[] }>(token, "/search", {
    method: "POST",
    body: { filter: { property: "object", value: "database" }, page_size: 50 },
  });
  return result.results.map((db) => ({
    id: db.id.replace(/-/g, ""),
    title: plain(db.title) || "Sem título",
    url: db.url,
  }));
}

/** Título da base e onde cada informação foi encontrada. */
export async function describeNotionDatabase(token: string, databaseId: string) {
  const schema = await notionFetch<DatabaseSchema>(token, `/databases/${databaseId}`);
  const m = detectMapping(schema);
  return {
    id: schema.id.replace(/-/g, ""),
    title: plain(schema.title) || "Sem título",
    url: schema.url,
    mapping: {
      titulo: m.title,
      status: m.status?.name ?? null,
      quando: m.scheduled,
      prazo: m.due,
      area: m.area?.name ?? null,
      prioridade: m.priority,
      esforco: m.effort,
      recorrencia: m.recurrence,
    },
  };
}

export type NotionDatabaseInfo = Awaited<ReturnType<typeof describeNotionDatabase>>;
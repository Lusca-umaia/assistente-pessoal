import { env } from "@/lib/env";
import { notionFetch } from "@/services/notion/client";
import { type NotionConfig } from "@/lib/notion/config";

export interface Option {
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
  multi_select?: { options: Option[] };
}

export interface DatabaseSchema {
  id: string;
  url: string;
  title: { plain_text: string }[];
  properties: Record<string, PropertySchema>;
}

export type StatusGroup = "todo" | "doing" | "done";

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

const DONE = /complete|conclu|feito|done|finaliz|entregue/i;
const DOING = /progress|andamento|fazendo|doing|iniciad/i;

function pick(props: PropertySchema[], override: string | null, types: string[], name?: RegExp) {
  if (override) return props.find((p) => p.name === override && types.includes(p.type)) ?? null;
  const ofType = props.filter((p) => types.includes(p.type));
  return (name && ofType.find((p) => name.test(p.name))) || null;
}

export function groupForName(name: string): StatusGroup {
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

/** As áreas como estão na base. */
export const areaOptions = (schema: DatabaseSchema, area: NonNullable<TaskMapping["area"]>): Option[] =>
  schema.properties[area.name]?.[area.type]?.options ?? [];

export const fetchSchema = ({ token, databaseId }: Pick<NotionConfig, "token" | "databaseId">) =>
  notionFetch<DatabaseSchema>(token, `/databases/${databaseId}`);

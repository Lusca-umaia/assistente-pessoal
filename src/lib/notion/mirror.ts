import type { TaskItem } from "@/generated/prisma/client";
import { sameLevel } from "@/lib/tasks/infer";
import type { TaskOptions } from "@/lib/tasks/proposal";
import { ensureArea } from "./areas";
import { NotionError, notionFetch } from "@/services/notion/client";
import { type NotionConfig } from "@/lib/notion/config";
import { type DatabaseSchema, detectMapping, fetchSchema, type TaskMapping } from "./schema";
import { optionsOf, type Page } from "./tasks";

/**
 * A cópia das tarefas no Notion. As tarefas moram no banco daqui; cada mudança
 * vai para a página espelhada, com os nomes de opção que a base usa.
 */

export interface NotionBase {
  config: NotionConfig;
  schema: DatabaseSchema;
  mapping: TaskMapping;
  options: TaskOptions;
}

export async function openBase(config: NotionConfig): Promise<NotionBase> {
  const schema = await fetchSchema(config);
  return { config, schema, mapping: detectMapping(schema), options: optionsOf(schema) };
}

const same = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }) === 0;

/** O valor daqui como opção de lá: o mesmo nome ou, em prioridade e esforço, o mesmo nível. */
function optionFor(value: string | null, allowed: string[], field?: "priority" | "effort") {
  if (!value) return null;
  return allowed.find((o) => same(o, value)) ?? (field ? sameLevel(value, allowed, field) : null);
}

/** Opção de "select" ou "status", conforme o tipo da propriedade. */
function choice(base: NotionBase, property: string, name: string | null) {
  const type = base.schema.properties[property]?.type === "status" ? "status" : "select";
  return { [type]: name ? { name } : null };
}

function statusValue(base: NotionBase, task: TaskItem) {
  const { status, statusOptions, groupOf } = base.mapping;
  if (!status) return null;
  if (status.type === "checkbox") return { checkbox: task.statusGroup === "done" };
  const group = task.statusGroup as "todo" | "doing" | "done";
  // Vale o nome que a tarefa já tem, se ele existe lá no mesmo grupo.
  const kept = task.status && groupOf[task.status] === group ? task.status : null;
  const name = kept ?? statusOptions[group] ?? (group === "doing" ? statusOptions.todo : null);
  return name ? { [status.type]: { name } } : null;
}

async function properties(base: NotionBase, task: TaskItem) {
  const m = base.mapping;
  const props: Record<string, unknown> = { [m.title]: { title: [{ text: { content: task.title } }] } };

  if (m.area) {
    let area = task.area;
    // A área criada aqui também passa a existir lá, com a mesma cor.
    if (area && !base.options.areas.some((a) => same(a.name, area!))) {
      try {
        base.options = await ensureArea(base.config, area, task.areaColor ?? "gray");
      } catch {
        area = null;
      }
    }
    const name = area ? (base.options.areas.find((a) => same(a.name, area!))?.name ?? null) : null;
    props[m.area.name] = m.area.type === "multi_select" ? { multi_select: name ? [{ name }] : [] } : { select: name ? { name } : null };
  }
  if (m.priority) props[m.priority] = choice(base, m.priority, optionFor(task.priority, base.options.priorities, "priority"));
  if (m.effort) props[m.effort] = choice(base, m.effort, optionFor(task.effort, base.options.efforts, "effort"));
  if (m.recurrence) props[m.recurrence] = choice(base, m.recurrence, optionFor(task.recurrence, base.options.recurrences));
  if (m.scheduled) props[m.scheduled] = { date: task.scheduledDate ? { start: task.scheduledDate } : null };
  if (m.due) props[m.due] = { date: task.dueDate ? { start: task.dueDate } : null };
  const status = statusValue(base, task);
  if (status && m.status) props[m.status.name] = status;
  return props;
}

/** O que muda na tarefa daqui depois de ir para lá. */
export interface PageLink {
  notionPageId: string;
  url: string;
  notionEditedAt: Date;
}

const linkOf = (page: Page): PageLink => ({ notionPageId: page.id, url: page.url, notionEditedAt: new Date(page.last_edited_time) });

/**
 * Cria a página ou atualiza a que já existe. Null se a página sumiu de lá:
 * a tarefa fica sem página e é criada de novo na próxima vez.
 */
export async function pushTask(base: NotionBase, task: TaskItem): Promise<PageLink | null> {
  const props = await properties(base, task);
  const { token, databaseId } = base.config;
  if (!task.notionPageId) {
    return linkOf(await notionFetch<Page>(token, "/pages", { method: "POST", body: { parent: { database_id: databaseId }, properties: props } }));
  }
  try {
    const page = await notionFetch<Page>(token, `/pages/${task.notionPageId}`, { method: "PATCH", body: { properties: props } });
    return page.archived || page.in_trash ? null : linkOf(page);
  } catch (error) {
    if (error instanceof NotionError && (error.status === 404 || error.status === 400)) return null;
    throw error;
  }
}

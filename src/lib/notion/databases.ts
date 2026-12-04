import { notionFetch } from "@/services/notion/client";
import { type DatabaseSchema, detectMapping, fetchSchema } from "./schema";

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
  const schema = await fetchSchema({ token, databaseId });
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

import { memo } from "@/lib/memo";
import { getNotionConfig } from "./client";
import { fetchTaskOptions } from "./tasks";

const TTL_MS = 15 * 60_000;

/** Áreas, prioridades e demais opções da base. Null sem o Notion conectado. */
export async function getTaskOptions(userId: number) {
  const config = await getNotionConfig(userId);
  if (!config) return null;
  return memo(`opcoes:${userId}:${config.databaseId}`, TTL_MS, () => fetchTaskOptions(config));
}

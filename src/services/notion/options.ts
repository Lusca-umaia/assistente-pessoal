import { memo, put } from "@/lib/memo";
import type { TaskOptions } from "@/services/tasks/proposal";
import { getNotionConfig, type NotionConfig } from "./client";
import { fetchTaskOptions } from "./tasks";

const TTL_MS = 15 * 60_000;
const keyOf = (userId: number, config: NotionConfig) => `opcoes:${userId}:${config.databaseId}`;

/** Áreas, prioridades e demais opções da base. Null sem o Notion conectado. */
export async function getTaskOptions(userId: number) {
  const config = await getNotionConfig(userId);
  if (!config) return null;
  return memo(keyOf(userId, config), TTL_MS, () => fetchTaskOptions(config));
}

/** Guarda as opções que acabaram de mudar, para a tela ver na hora. */
export const setTaskOptions = (userId: number, config: NotionConfig, options: TaskOptions) => put(keyOf(userId, config), TTL_MS, options);

import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";
import { getNotionConfig, maskToken } from "@/services/notion/client";
import { describeNotionDatabase, type NotionDatabaseInfo } from "@/services/notion/tasks";
import { NotionConnect, type NotionStatus } from "./notion-connect";

export const metadata: Metadata = { title: "Integrações" };

/** Conexões externas do Jarvis (por enquanto, a base de tarefas do Notion). */
export default async function IntegrationsPage() {
  const user = await requireOnboardedUser();
  const [config, saved, taskCount] = await Promise.all([
    getNotionConfig(user.id),
    prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { notionToken: true, notionDatabaseTitle: true, notionSyncedAt: true, notionSyncError: true },
    }),
    prisma.notionTask.count({ where: { userId: user.id } }),
  ]);

  // Confere a base agora, para mostrar o título e as propriedades encontradas.
  let database: NotionDatabaseInfo | null = null;
  let checkError: string | null = null;
  if (config) {
    try {
      database = await describeNotionDatabase(config.token, config.databaseId);
    } catch (error) {
      checkError = error instanceof Error ? error.message : String(error);
    }
  }

  const status: NotionStatus = {
    connected: config !== null,
    source: config?.source ?? null,
    tokenMasked: config ? maskToken(config.token) : null,
    hasSavedToken: Boolean(saved.notionToken),
    database,
    databaseTitle: database?.title ?? saved.notionDatabaseTitle,
    checkError,
    syncedAt: saved.notionSyncedAt?.toISOString() ?? null,
    syncError: saved.notionSyncError,
    taskCount,
    envDatabaseId: env.notion.databaseId,
  };

  return (
    <>
      <PageHeader title="Integrações" description="Conecte as fontes que alimentam a sua central" />
      <NotionConnect status={status} />
    </>
  );
}

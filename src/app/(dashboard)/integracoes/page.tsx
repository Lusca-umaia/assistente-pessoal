import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";
import { getInbox, isGmailConnected } from "@/services/google/gmail";
import { getNotionConfig, maskToken } from "@/services/notion/client";
import { describeNotionDatabase, type NotionDatabaseInfo } from "@/services/notion/tasks";
import { GmailConnect, type GmailStatus } from "./gmail-connect";
import { NotionConnect, type NotionStatus } from "./notion-connect";

export const metadata: Metadata = { title: "Integrações" };

async function loadNotion(userId: number): Promise<NotionStatus> {
  const [config, saved, taskCount] = await Promise.all([
    getNotionConfig(userId),
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { notionToken: true, notionDatabaseTitle: true, notionSyncedAt: true, notionSyncError: true },
    }),
    prisma.notionTask.count({ where: { userId } }),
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

  return {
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
}

async function loadGmail(user: { id: number; email: string }): Promise<GmailStatus> {
  if (!(await isGmailConnected(user.id))) return { connected: false, account: user.email, unread: null, error: null };
  const { inbox, error } = await getInbox(user.id);
  return { connected: true, account: user.email, unread: inbox?.unread ?? null, error };
}

/** Conexões externas do Jarvis: base de tarefas do Notion e Gmail. */
export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const user = await requireOnboardedUser();
  const [{ erro }, notion, gmail] = await Promise.all([searchParams, loadNotion(user.id), loadGmail(user)]);

  return (
    <>
      <PageHeader title="Integrações" description="Conecte as fontes que alimentam a sua central" />
      <div className="space-y-6">
        <NotionConnect status={notion} />
        <GmailConnect status={gmail} flowError={erro ?? null} />
      </div>
    </>
  );
}

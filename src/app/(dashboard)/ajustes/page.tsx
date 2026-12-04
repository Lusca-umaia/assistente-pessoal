import type { Metadata } from "next";
import { Connections } from "@/app/(dashboard)/ajustes/components/connections";
import type { NotionStatus } from "@/app/(dashboard)/ajustes/components/notion-settings";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";
import { listIntegrations } from "@/lib/integrations/status";
import { getNotionConfig, maskToken } from "@/lib/notion/config";
import { describeNotionDatabase, type NotionDatabaseInfo } from "@/lib/notion/databases";

export const metadata: Metadata = { title: "Conexões" };

async function loadNotion(userId: number): Promise<NotionStatus> {
  const [config, saved] = await Promise.all([
    getNotionConfig(userId),
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { notionToken: true, notionDatabaseTitle: true, notionSyncedAt: true },
    }),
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
    envDatabaseId: env.notion.databaseId,
    timeZone: env.timeZone,
  };
}

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const user = await requireOnboardedUser();
  const [{ erro }, { views, city }, notion] = await Promise.all([
    searchParams,
    listIntegrations(user, ["agenda", "drive", "gmail", "notion", "clima", "cotacoes", "noticias", "busca"]),
    loadNotion(user.id),
  ]);

  return <Connections views={views} account={user.email} city={city} notion={notion} flowError={erro ?? null} />;
}

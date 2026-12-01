import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";
import { getGeminiKey } from "@/services/ai/model";
import { INTEGRATION_KEYS } from "@/services/integrations/settings";
import { listIntegrations } from "@/services/integrations/status";
import { getNotionConfig, maskToken } from "@/services/notion/client";
import { describeNotionDatabase, type NotionDatabaseInfo } from "@/services/notion/tasks";
import { IntegrationList } from "@/features/settings/connections";
import type { NotionStatus } from "@/features/settings/notion-settings";

export const metadata: Metadata = { title: "Integrações" };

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

/** Todas as conexões do Jarvis em um só lugar. */
export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const user = await requireOnboardedUser();
  const [{ erro }, { views, city, ai }, notion, geminiKey] = await Promise.all([
    searchParams,
    listIntegrations(user, INTEGRATION_KEYS),
    loadNotion(user.id),
    getGeminiKey(user.id),
  ]);
  const aiStatus = {
    ...ai,
    localModel: env.ai.model,
    keyMasked: geminiKey && maskToken(geminiKey.key),
    keySource: geminiKey?.source ?? null,
  };

  return (
    <>
      <PageHeader title="Integrações" description="Tudo o que o Jarvis usa, em um só lugar" />
      <IntegrationList views={views} account={user.email} city={city} notion={notion} ai={aiStatus} flowError={erro ?? null} />
    </>
  );
}

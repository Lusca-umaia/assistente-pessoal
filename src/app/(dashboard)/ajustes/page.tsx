import type { Metadata } from "next";
import { Connections } from "@/app/(dashboard)/ajustes/components/connections";
import type { NotionStatus } from "@/app/(dashboard)/ajustes/components/notion-settings";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { requireOnboardedUser } from "@/lib/session";
import { listIntegrations } from "@/lib/integrations/status";
import { getNotionConfig, maskToken } from "@/lib/notion/config";
import { describeNotionDatabase, type NotionDatabaseInfo } from "@/lib/notion/databases";
import type { CalendarChoice } from "@/app/(dashboard)/ajustes/components/calendar-picker";
import { getCalendars, isEnabled } from "@/lib/integrations/settings";
import { getGoogleClient, hasScope } from "@/services/google/auth";
import { listCalendars } from "@/services/google/calendar";
import { withTimeout } from "@/utils/promise";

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

const CALENDARS_MS = 5000;

/** As agendas da conta e quais o Jarvis lê. Null com a Agenda desligada ou sem resposta. */
async function loadCalendars(user: Awaited<ReturnType<typeof requireOnboardedUser>>): Promise<CalendarChoice | null> {
  if (!user.googleRefreshToken || !hasScope(user.googleScopes, "agenda") || !(await isEnabled(user.id, "agenda"))) return null;
  const all = await withTimeout(getGoogleClient(user.id).then(listCalendars), CALENDARS_MS, null).catch(() => null);
  if (!all) return null;
  const chosen = await getCalendars(user.id);
  // "primary" é como a principal fica antes de qualquer escolha.
  const ids = chosen.map((c) => (c.id === "primary" ? (all.find((a) => a.primary)?.id ?? c.id) : c.id));
  return { all, chosen: ids };
}

export default async function ConnectionsPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const user = await requireOnboardedUser();
  const [{ erro }, { views, city }, notion, calendars] = await Promise.all([
    searchParams,
    listIntegrations(user, ["agenda", "drive", "gmail", "notion", "clima", "cotacoes", "noticias", "busca"]),
    loadNotion(user.id),
    loadCalendars(user),
  ]);

  return <Connections views={views} account={user.email} city={city} notion={notion} calendars={calendars} flowError={erro ?? null} />;
}

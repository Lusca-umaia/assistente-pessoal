import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { isEnabled } from "@/lib/integrations/settings";

/** Conexão em uso: a salva em Ajustes ou, na falta dela, a do .env. */
export interface NotionConfig {
  token: string;
  databaseId: string;
  source: "app" | "env";
}

export async function getNotionConfig(userId: number): Promise<NotionConfig | null> {
  if (!(await isEnabled(userId, "notion"))) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { notionToken: true, notionDatabaseId: true },
  });

  if (user?.notionToken && user.notionDatabaseId) {
    return { token: user.notionToken, databaseId: user.notionDatabaseId, source: "app" };
  }
  if (env.notion.token && env.notion.databaseId) {
    return { token: env.notion.token, databaseId: env.notion.databaseId, source: "env" };
  }
  return null;
}

/** Mostra só o fim do token na tela. */
export const maskToken = (token: string) => `${token.slice(0, 4)}••••${token.slice(-4)}`;

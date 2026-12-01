import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { isEnabled } from "@/services/integrations/settings";

const API = process.env.NOTION_API_URL ?? "https://api.notion.com/v1";
const VERSION = "2022-06-28";
const TIMEOUT_MS = 15_000;

export class NotionError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Mensagens mais úteis para os erros comuns de configuração. */
function explain(status: number, code: string | undefined, message: string) {
  if (status === 401) return "Token do Notion inválido. Confira o token da integração.";
  if (status === 403)
    return "A integração do Notion não tem permissão para isso. Em notion.so/profile/integrations, marque Ler, Atualizar e Inserir conteúdo.";
  if (status === 404 || code === "object_not_found")
    return "Base do Notion não encontrada. Confira o link da base e se ela foi compartilhada com a integração (••• → Conexões).";
  if (status === 429) return "Limite de requisições do Notion atingido. Tente de novo em instantes.";
  return `Notion respondeu ${status}: ${message}`;
}

/** Chamada à API do Notion com o token de uma integração. */
export async function notionFetch<T>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": VERSION,
      "Content-Type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });

  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))) as { code?: string; message?: string };
    throw new NotionError(explain(response.status, error.code, error.message ?? response.statusText), response.status);
  }

  return response.json() as Promise<T>;
}

/** Conexão em uso: a salva pela tela Integrações ou, na falta dela, a do .env. */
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

import "server-only";
import axios from "axios";

const VERSION = "2022-06-28";

/** API do Notion. O token muda por pessoa, então vai em cada chamada. */
const notionApi = axios.create({
  baseURL: process.env.NOTION_API_URL ?? "https://api.notion.com/v1",
  timeout: 15_000,
  headers: { "Notion-Version": VERSION, "Content-Type": "application/json" },
});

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
  try {
    const { data } = await notionApi.request<T>({
      url: path,
      method: init.method ?? "GET",
      data: init.body,
      headers: { Authorization: `Bearer ${token}` },
    });
    return data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      const body = (error.response.data ?? {}) as { code?: string; message?: string };
      throw new NotionError(explain(error.response.status, body.code, body.message ?? error.response.statusText), error.response.status);
    }
    throw error;
  }
}

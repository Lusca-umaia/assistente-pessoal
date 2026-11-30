import { google, type gmail_v1 } from "googleapis";
import { memo } from "@/lib/memo";
import { prisma } from "@/lib/prisma";
import { getGoogleClient, hasGmailScope } from "./auth";

/** E-mail resumido para a central (somente leitura). */
export interface EmailSummary {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  receivedAt: string; // ISO
  important: boolean;
  url: string;
}

export interface Inbox {
  /** Não lidos na aba Principal, nos últimos dias. */
  unread: number;
  emails: EmailSummary[];
}

const INBOX_QUERY = "in:inbox is:unread category:primary newer_than:3d";
const MAX_EMAILS = 8;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

/** Tira entidades HTML e os caracteres invisíveis que e-mails de marketing usam. */
const clean = (text: string) =>
  text
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, entity: string) => ENTITIES[entity])
    .replace(/[​-‏͏­﻿]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const header = (m: gmail_v1.Schema$Message, name: string) =>
  m.payload?.headers?.find((h) => h.name?.toLowerCase() === name)?.value ?? "";

/** "Fulano <a@b.com>" vira "Fulano"; sem nome, fica o endereço. */
function senderName(value: string) {
  const match = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return (match ? match[1].trim() || match[2] : value.trim()) || "Remetente desconhecido";
}

/** Texto simples da mensagem (a parte text/plain, ou o HTML sem marcação). */
function bodyText(part: gmail_v1.Schema$MessagePart | undefined): string {
  if (!part) return "";
  const data = part.body?.data ? Buffer.from(part.body.data, "base64url").toString("utf8") : "";
  if (part.mimeType === "text/plain" && data) return clean(data);

  const children = part.parts ?? [];
  const ordered = [...children].sort((a, b) => Number(b.mimeType === "text/plain") - Number(a.mimeType === "text/plain"));
  for (const child of ordered) {
    const text = bodyText(child);
    if (text) return text;
  }
  if (part.mimeType !== "text/html") return "";
  return clean(data.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " "));
}

const toSummary = (m: gmail_v1.Schema$Message, account: string): EmailSummary => ({
  id: m.id!,
  from: clean(senderName(header(m, "from"))),
  subject: clean(header(m, "subject")) || "Sem assunto",
  snippet: clean(m.snippet ?? ""),
  receivedAt: new Date(Number(m.internalDate ?? Date.now())).toISOString(),
  important: m.labelIds?.includes("IMPORTANT") ?? false,
  url: `https://mail.google.com/mail/?authuser=${encodeURIComponent(account)}#all/${m.threadId ?? m.id}`,
});

/** O Gmail está autorizado no Google e ligado na tela Integrações? */
export async function isGmailConnected(userId: number) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { gmailEnabled: true, googleScopes: true } });
  return Boolean(user?.gmailEnabled && hasGmailScope(user.googleScopes));
}

async function connect(userId: number) {
  const [auth, user] = await Promise.all([
    getGoogleClient(userId),
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } }),
  ]);
  return { gmail: google.gmail({ version: "v1", auth }), account: user.email };
}

/** Busca mensagens com a sintaxe de pesquisa do Gmail. */
export async function searchEmails(userId: number, query: string, max = MAX_EMAILS) {
  const { gmail, account } = await connect(userId);
  const { data } = await gmail.users.messages.list({ userId: "me", q: query, maxResults: max });

  const messages = await Promise.all(
    (data.messages ?? []).map((m) =>
      gmail.users.messages.get({ userId: "me", id: m.id!, format: "metadata", metadataHeaders: ["From", "Subject"] }),
    ),
  );
  const emails = messages
    .map(({ data: m }) => toSummary(m, account))
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  // Com menos resultados que o máximo, a contagem é exata; acima disso, o Gmail estima.
  const total = emails.length < max ? emails.length : Math.max(data.resultSizeEstimate ?? 0, emails.length);
  return { emails, total };
}

/** Conteúdo de uma mensagem em texto, para o chat responder sobre ela. */
export async function getEmailText(userId: number, id: string, maxChars = 2500) {
  const { gmail } = await connect(userId);
  const { data } = await gmail.users.messages.get({ userId: "me", id, format: "full" });
  return bodyText(data.payload ?? undefined).slice(0, maxChars);
}

/** Não lidos recentes da caixa principal. Cache de 3 min. */
export async function getInbox(userId: number): Promise<{ inbox: Inbox | null; error: string | null }> {
  let error: string | null = null;
  const inbox = await memo(inboxKey(userId), 3 * 60_000, async (): Promise<Inbox> => {
    try {
      const { emails, total } = await searchEmails(userId, INBOX_QUERY);
      return { unread: total, emails };
    } catch (e) {
      error = explainGmailError(e);
      throw new Error(error);
    }
  });
  return { inbox, error };
}

export const inboxKey = (userId: number) => `gmail:${userId}`;

/** Erros comuns do Gmail em linguagem de quem usa. */
export function explainGmailError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/has not been used|is disabled|accessNotConfigured/i.test(message))
    return "A Gmail API está desativada no Google Cloud. Ative em APIs e serviços, Biblioteca, Gmail API.";
  if (/insufficient/i.test(message)) return "A leitura do Gmail não foi autorizada. Conecte de novo em Integrações.";
  if (/invalid_grant/i.test(message)) return "O acesso ao Google expirou. Saia e entre de novo.";
  return message;
}

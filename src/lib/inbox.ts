import { cachedQuery } from "@/lib/query-client";
import { explainGoogleError } from "@/services/google/auth";
import { INBOX_QUERY, type Inbox, MAX_INBOX, searchEmails } from "@/services/google/gmail";

/** Chave do cache da caixa de entrada; Ajustes a descarta ao desconectar. */
export const inboxKey = (userId: number) => ["gmail", userId] as const;

/** Não lidos recentes da caixa principal. Cache de 3 min. */
export async function getInbox(userId: number): Promise<{ inbox: Inbox | null; error: string | null }> {
  let error: string | null = null;
  const inbox = await cachedQuery(inboxKey(userId), 3 * 60_000, async (): Promise<Inbox> => {
    try {
      const { emails, total } = await searchEmails(userId, INBOX_QUERY, MAX_INBOX);
      return { unread: total, emails };
    } catch (e) {
      error = explainGoogleError(e, "gmail");
      throw new Error(error);
    }
  });
  return { inbox, error };
}

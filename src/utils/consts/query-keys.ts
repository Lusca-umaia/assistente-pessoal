/** Chaves das queries do navegador (TanStack Query). */
export const VOICES_QUERY_KEY = ["voices"] as const;
export const LISTENER_QUERY_KEY = ["listener"] as const;
/** A triagem muda quando chegam e-mails novos: a lista de ids faz parte da chave. */
export const emailDigestQueryKey = (inboxIds: string) => ["email-digest", inboxIds] as const;

/** Até quantos não lidos se conta; acima disso, mostra "100+". */
export const UNREAD_LIMIT = 100;

export const unreadCount = (n: number) => (n >= UNREAD_LIMIT ? `${UNREAD_LIMIT}+` : String(n));

/** "1 e-mail", "12 e-mails", "100+ e-mails". */
export const unreadLabel = (n: number) => (n === 1 ? "1 e-mail" : `${unreadCount(n)} e-mails`);

/** Para ser falado: "mais de 100 e-mails não lidos". */
export const spokenUnread = (n: number) =>
  n >= UNREAD_LIMIT ? `mais de ${UNREAD_LIMIT} e-mails não lidos` : `${unreadLabel(n)} não lido${n === 1 ? "" : "s"}`;

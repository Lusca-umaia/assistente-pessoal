import type { User } from "@/generated/prisma/client";
import { today } from "@/utils/date";
import { cachedQuery } from "@/lib/query-client";
import type { UpcomingEvent } from "@/lib/focus/closing";
import { getSettings } from "@/lib/integrations/settings";
import { listUpcoming } from "./agenda";

const DAYS = 14;
const TTL_MS = 10 * 60_000;

/** Compromissos dos próximos dias. Null quando a agenda está desligada ou não respondeu. */
export async function getUpcoming(user: User): Promise<UpcomingEvent[] | null> {
  const { enabled } = await getSettings(user.id);
  if (!enabled.agenda || user.googleRefreshToken === null) return null;
  return cachedQuery(["proximos", user.id, today()], TTL_MS, () => listUpcoming(user.id, DAYS));
}

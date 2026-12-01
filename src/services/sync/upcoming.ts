import type { User } from "@/generated/prisma/client";
import { today } from "@/lib/date";
import { memo } from "@/lib/memo";
import type { UpcomingEvent } from "@/services/focus/closing";
import { getSettings } from "@/services/integrations/settings";
import { listUpcoming } from "./agenda";

const DAYS = 14;
const TTL_MS = 10 * 60_000;

/** Compromissos dos próximos dias. Null quando a agenda está desligada ou não respondeu. */
export async function getUpcoming(user: User): Promise<UpcomingEvent[] | null> {
  const { enabled } = await getSettings(user.id);
  if (!enabled.agenda || user.googleRefreshToken === null) return null;
  return memo(`proximos:${user.id}:${today()}`, TTL_MS, () => listUpcoming(user.id, DAYS));
}

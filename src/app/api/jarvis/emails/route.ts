import { env } from "@/lib/env";
import { getCurrentUser } from "@/lib/session";
import { isGmailConnected } from "@/services/google/gmail";
import { getInbox } from "@/lib/inbox";
import { isEnabled } from "@/lib/integrations/settings";
import { getDigest } from "@/lib/jarvis/emails";

/** Resumo dos e-mails úteis. Null quando a IA ou o Gmail não estão disponíveis. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });

  const [gmail, ai] = await Promise.all([isGmailConnected(user.id), isEnabled(user.id, "ia")]);
  if (!gmail || !ai) return Response.json(null);

  const { inbox } = await getInbox(user.id);
  return Response.json(inbox && (await getDigest(user, inbox.emails, env.timeZone)));
}

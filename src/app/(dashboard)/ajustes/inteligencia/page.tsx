import type { Metadata } from "next";
import { AiSettings } from "@/features/settings/ai-settings";
import { env } from "@/lib/env";
import { requireOnboardedUser } from "@/lib/session";
import { getGeminiKey } from "@/services/ai/model";
import { listIntegrations } from "@/services/integrations/status";
import { maskToken } from "@/services/notion/client";

export const metadata: Metadata = { title: "Inteligência" };

export default async function AiPage() {
  const user = await requireOnboardedUser();
  const [{ views, ai }, key] = await Promise.all([listIntegrations(user, ["ia"]), getGeminiKey(user.id)]);

  return (
    <AiSettings
      view={views[0]}
      status={{ ...ai, localModel: env.ai.model, keyMasked: key && maskToken(key.key), keySource: key?.source ?? null }}
    />
  );
}

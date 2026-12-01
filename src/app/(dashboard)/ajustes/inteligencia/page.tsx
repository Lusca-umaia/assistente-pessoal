import type { Metadata } from "next";
import { AiSettings } from "@/features/settings/ai-settings";
import { env } from "@/lib/env";
import { requireOnboardedUser } from "@/lib/session";
import { getGeminiKey } from "@/services/ai/model";
import { getSettings } from "@/services/integrations/settings";
import { listIntegrations } from "@/services/integrations/status";
import { maskToken } from "@/services/notion/client";
import { usesGpuVoice } from "@/services/voice/voices";

export const metadata: Metadata = { title: "Inteligência" };

export default async function AiPage() {
  const user = await requireOnboardedUser();
  const [{ views, ai }, key, { enabled, voice }] = await Promise.all([listIntegrations(user, ["ia"]), getGeminiKey(user.id), getSettings(user.id)]);

  return (
    <AiSettings
      view={views[0]}
      status={{ ...ai, localBlocked: enabled.voz && usesGpuVoice(voice), localModel: env.ai.model, keyMasked: key && maskToken(key.key), keySource: key?.source ?? null }}
    />
  );
}

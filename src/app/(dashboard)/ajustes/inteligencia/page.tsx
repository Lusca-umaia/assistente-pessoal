import type { Metadata } from "next";
import { AiSettings } from "@/app/(dashboard)/ajustes/components/ai-settings";
import { env } from "@/lib/env";
import { requireOnboardedUser } from "@/lib/session";
import { getGeminiKey } from "@/lib/ai/model";
import { getSettings } from "@/lib/integrations/settings";
import { listIntegrations } from "@/lib/integrations/status";
import { maskToken } from "@/lib/notion/config";
import { usesGpuVoice } from "@/lib/voice/voices";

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

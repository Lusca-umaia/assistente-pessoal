import type { Metadata } from "next";
import { VoiceSettings } from "@/features/settings/voice-settings";
import { requireOnboardedUser } from "@/lib/session";
import { getSettings } from "@/services/integrations/settings";
import { resolveVoice } from "@/services/voice/piper";

export const metadata: Metadata = { title: "Voz e conversa" };

export default async function VoicePage() {
  const user = await requireOnboardedUser();
  const { enabled, voice, treatment } = await getSettings(user.id);

  return <VoiceSettings enabled={enabled.voz} model={resolveVoice(voice)} treatment={treatment} />;
}

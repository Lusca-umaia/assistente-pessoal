import type { Metadata } from "next";
import { VoiceSettings } from "@/features/settings/voice-settings";
import { requireOnboardedUser } from "@/lib/session";
import { getGeminiKey } from "@/services/ai/model";
import { getSettings } from "@/services/integrations/settings";
import { isParakeetInstalled } from "@/services/voice/parakeet";
import { resolveVoice } from "@/services/voice/voices";

export const metadata: Metadata = { title: "Voz e conversa" };

export default async function VoicePage() {
  const user = await requireOnboardedUser();
  const [{ enabled, voice, treatment, ai }, key] = await Promise.all([getSettings(user.id), getGeminiKey(user.id)]);
  const gemini = ai.provider === "gemini" && ai.geminiModel !== null && key !== null;

  return <VoiceSettings enabled={enabled.voz} model={resolveVoice(voice)} treatment={treatment} listener={isParakeetInstalled()} gemini={gemini} />;
}

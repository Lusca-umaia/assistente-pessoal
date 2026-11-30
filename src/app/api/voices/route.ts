import { z } from "zod";
import { getCurrentUser } from "@/lib/session";
import { getSettings, setVoice } from "@/services/integrations/settings";
import { VOICES } from "@/services/voice/catalog";
import { installJob, startInstall } from "@/services/voice/install";
import { installedVoices, isVoiceInstalled, resolveVoice } from "@/services/voice/piper";

export interface VoiceView {
  id: string;
  name: string;
  description: string;
  sizeMb: number;
  license: string;
  installed: boolean;
  active: boolean;
  /** De 0 a 1 enquanto baixa; null quando não está baixando. */
  progress: number | null;
  error: string | null;
}

async function list(userId: number): Promise<VoiceView[]> {
  const active = resolveVoice((await getSettings(userId)).voice);
  return VOICES.map((v) => {
    const job = installJob(v.id);
    return {
      ...v,
      installed: isVoiceInstalled(v.id),
      active: v.id === active,
      progress: job?.running ? job.progress : null,
      error: job?.error ?? null,
    };
  });
}

/** Vozes em português: instaladas, baixando e em uso. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });
  return Response.json(await list(user.id));
}

const bodySchema = z.object({
  voice: z.string().refine((id) => VOICES.some((v) => v.id === id) || installedVoices().includes(id)),
  action: z.enum(["install", "use"]),
});

/** Baixa uma voz do catálogo ou passa a usá-la. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return new Response("Pedido inválido.", { status: 400 });

  const { voice, action } = body.data;
  if (action === "install") startInstall(voice);
  else if (isVoiceInstalled(voice)) await setVoice(user.id, voice);
  else return new Response("Essa voz ainda não foi baixada.", { status: 409 });

  return Response.json(await list(user.id));
}

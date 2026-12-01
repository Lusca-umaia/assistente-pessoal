import { getCurrentUser } from "@/lib/session";
import { installJob, LISTENER, startInstall } from "@/services/voice/install";
import { isParakeetInstalled, parakeetSupported } from "@/services/voice/parakeet";

export interface ListenerView {
  supported: boolean;
  installed: boolean;
  /** De 0 a 1 enquanto baixa; null quando não está baixando. */
  progress: number | null;
  error: string | null;
}

function view(): ListenerView {
  const job = installJob(LISTENER);
  return {
    supported: parakeetSupported(),
    installed: isParakeetInstalled(),
    progress: job?.running ? job.progress : null,
    error: job?.error ?? null,
  };
}

/** O reconhecimento de fala deste computador: instalado, baixando ou não. */
export async function GET() {
  if (!(await getCurrentUser())) return new Response("Não autenticado.", { status: 401 });
  return Response.json(view());
}

/** Começa a baixar. */
export async function POST() {
  if (!(await getCurrentUser())) return new Response("Não autenticado.", { status: 401 });
  if (!parakeetSupported()) return new Response("Só roda no Windows.", { status: 409 });
  startInstall(LISTENER);
  return Response.json(view());
}

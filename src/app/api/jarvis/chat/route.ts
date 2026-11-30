import { z } from "zod";
import { getCurrentUser } from "@/lib/session";
import { loadDashboard } from "@/services/dashboard/load";
import { answer, type ChatEvent } from "@/services/jarvis/chat";

const bodySchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000), private: z.boolean().optional() }))
    .min(1)
    .max(40),
});

/** Conversa com o Jarvis. Responde em partes: um evento JSON por linha. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Não autenticado.", { status: 401 });

  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return new Response("Mensagem inválida.", { status: 400 });

  const encoder = new TextEncoder();
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort());

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ChatEvent) => {
        if (!abort.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        const data = await loadDashboard(user);
        for await (const event of answer(user, data, body.data.messages, abort.signal)) send(event);
      } catch (error) {
        send({ type: "error", text: error instanceof Error ? error.message : "Não foi possível responder." });
      }
      if (!abort.signal.aborted) controller.close();
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}

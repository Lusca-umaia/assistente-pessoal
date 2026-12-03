/**
 * O modelo local atende um pedido de cada vez. Para a conversa não esperar na
 * fila, o que roda ao fundo (falas, triagem de e-mails) é interrompido quando
 * ela começa e refeito quando ela termina.
 */
interface Gate {
  chats: number;
  running: Set<AbortController>;
  waiting: (() => void)[];
}

// No globalThis porque o Next carrega este arquivo mais de uma vez (páginas e rotas).
const gate = ((globalThis as unknown as { llmGate?: Gate }).llmGate ??= { chats: 0, running: new Set(), waiting: [] });

/** Começa uma conversa. Chame a função devolvida quando ela terminar. */
export function startChat() {
  gate.chats++;
  for (const controller of gate.running) controller.abort();

  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    gate.chats--;
    if (gate.chats === 0) for (const resume of gate.waiting.splice(0)) resume();
  };
}

/** Roda ao fundo: espera a conversa e recomeça se for interrompido por ela. */
export async function inBackground<T>(job: (signal: AbortSignal) => Promise<T>): Promise<T> {
  while (true) {
    while (gate.chats > 0) await new Promise<void>((resolve) => gate.waiting.push(resolve));
    const controller = new AbortController();
    gate.running.add(controller);
    try {
      return await job(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      gate.running.delete(controller);
    }
  }
}

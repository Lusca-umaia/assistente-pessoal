import { z } from "zod";
import { env } from "@/lib/env";
import { ensureOllama } from "./ollama";
import type { ChatMessage } from "./types";

/**
 * Único ponto de contato com a IA: o Ollama, rodando neste computador.

 * - streamText: a resposta em partes, conforme o modelo escreve (chat).
 * - generateJson: uma resposta em JSON, validada com um schema do Zod.
 */

export interface Options {
  /** Mais baixo = mais previsível. */
  temperature?: number;
  signal?: AbortSignal;
}

/** Mantém o modelo carregado entre um pedido e outro. */
const KEEP_ALIVE = "30m";

function body(messages: ChatMessage[], options: Options, stream: boolean, jsonSchema?: object) {
  return JSON.stringify({
    model: env.ai.model,
    messages,
    stream,
    think: false, // sem raciocínio estendido: mais rápido
    keep_alive: KEEP_ALIVE,
    ...(jsonSchema && { format: jsonSchema }),
    options: { temperature: options.temperature ?? 0.3, num_ctx: env.ai.contextSize },
  });
}

/** Chama o Ollama; se ele estiver desligado, tenta ligá-lo uma vez. */
async function post(payload: string, signal?: AbortSignal): Promise<Response> {
  const request = () =>
    fetch(new URL("/api/chat", env.ai.baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(env.ai.timeoutMs)]) : AbortSignal.timeout(env.ai.timeoutMs),
    });

  let response: Response;
  try {
    response = await request();
  } catch (error) {
    if (signal?.aborted || !(await ensureOllama())) {
      throw signal?.aborted ? error : new Error(`IA indisponível em ${env.ai.baseUrl}. O Ollama está rodando?`);
    }
    response = await request();
  }
  if (!response.ok) {
    const detail = await response.json().catch(() => null);
    throw new Error(`Erro na IA: ${detail?.error ?? response.status}`);
  }
  return response;
}

const withoutThinking = (text: string) => text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();

/** A resposta em partes. O Ollama manda um JSON por linha. */
export async function* streamText(messages: ChatMessage[], options: Options = {}): AsyncGenerator<string> {
  const response = await post(body(messages, options, true), options.signal);
  if (!response.body) return;

  const decoder = new TextDecoder();
  let pending = "";
  for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(bytes, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim().startsWith("{")) continue;
      const text = JSON.parse(line).message?.content;
      if (text) yield String(text);
    }
  }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(withoutThinking(raw).replace(/^```(?:json)?\s*|\s*```$/g, "").trim());
  } catch {
    return undefined;
  }
}

/**
 * Pede uma resposta em JSON e valida com o schema. Se vier inválida, tenta mais
 * uma vez mostrando o erro ao modelo. A IA só devolve dados; quem decide o que
 * salvar é a aplicação.
 */
export async function generateJson<T>(schema: z.ZodType<T>, messages: ChatMessage[], options: Options = {}): Promise<T> {
  const jsonSchema = z.toJSONSchema(schema);
  let attempt = messages;

  for (let i = 0; i < 2; i++) {
    const response = await post(body(attempt, options, false, jsonSchema), options.signal);
    const raw = String((await response.json())?.message?.content ?? "");
    const parsed = schema.safeParse(parseJson(raw));
    if (parsed.success) return parsed.data;

    attempt = [
      ...messages,
      { role: "assistant", content: raw },
      { role: "user", content: `O JSON veio fora do formato: ${z.prettifyError(parsed.error)}\nResponda de novo apenas com o JSON válido.` },
    ];
  }
  throw new Error("O modelo não retornou um JSON válido após 2 tentativas.");
}

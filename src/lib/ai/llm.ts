import { z } from "zod";
import { geminiStream, geminiText } from "@/services/ai/gemini";
import { localStream, localText } from "@/services/ai/local";
import type { Model } from "./model";
import { inBackground } from "./priority";
import type { Kind } from "./tuning";
import type { ChatMessage } from "@/@types/ai";

/**
 * Único ponto de contato com os modelos. Quem chama escolhe o modelo com
 * `getModel` e adapta o pedido ao perfil dele; aqui ficam as diferenças de
 * cada provedor e a troca para o modelo reserva.
 */
export interface Options {
  /** O tipo de tarefa define temperatura, raciocínio e tamanho (tuning.ts). */
  kind: Kind;
  /** Só no modelo local, no lugar do padrão da tarefa. */
  temperature?: number;
  maxTokens?: number;
  /** Pode esperar: no modelo local, dá a vez para a conversa. */
  background?: boolean;
  /** Usar o modelo reserva se este falhar (padrão: sim). */
  fallback?: boolean;
  signal?: AbortSignal;
}

function run(model: Model, messages: ChatMessage[], options: Options, jsonSchema?: object): Promise<string> {
  const { kind, temperature, maxTokens, background, signal } = options;
  if (model.provider === "gemini") {
    return geminiText({ apiKey: model.apiKey!, model: model.name, messages, kind, jsonSchema, signal });
  }
  const request = { messages, kind, temperature, maxTokens, jsonSchema };
  return background
    ? inBackground((turn) => localText({ ...request, signal: signal ? AbortSignal.any([turn, signal]) : turn }))
    : localText({ ...request, signal });
}

async function withFallback<T>(model: Model, options: Options, job: (model: Model) => Promise<T>): Promise<T> {
  try {
    return await job(model);
  } catch (error) {
    if (!model.fallback || options.fallback === false || options.signal?.aborted) throw error;
    console.warn(`[ia] ${model.name}: ${error instanceof Error ? error.message : error} Usando ${model.fallback.name}.`);
    return job(model.fallback);
  }
}

const withoutThinking = (text: string) => text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();

/** Texto livre (falas do briefing). */
export function generateText(model: Model, messages: ChatMessage[], options: Options) {
  return withFallback(model, options, async (m) => withoutThinking(await run(m, messages, options)));
}

/**
 * Texto em partes, conforme o modelo escreve (chat). As mensagens são montadas
 * para o modelo que responder: o reserva recebe um pedido do tamanho dele.
 */
export async function* streamText(model: Model, messagesFor: (model: Model) => ChatMessage[], options: Options): AsyncGenerator<string> {
  const { kind, temperature, maxTokens, signal } = options;
  const messages = messagesFor(model);
  let started = false;
  try {
    const stream =
      model.provider === "gemini"
        ? geminiStream({ apiKey: model.apiKey!, model: model.name, messages, kind, signal })
        : localStream({ messages, kind, temperature, maxTokens, signal });
    for await (const text of stream) {
      started = true;
      yield text;
    }
  } catch (error) {
    if (signal?.aborted) return;
    // Depois que a resposta começou, trocar de modelo misturaria as duas.
    if (started || !model.fallback || options.fallback === false) throw error;
    console.warn(`[ia] ${model.name}: ${error instanceof Error ? error.message : error} Usando ${model.fallback.name}.`);
    yield* streamText(model.fallback, messagesFor, options);
  }
}

function parseJson(raw: string): unknown {
  const cleaned = withoutThinking(raw).replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return undefined;
  }
}

/**
 * Pede uma resposta JSON e valida com o schema. Se vier inválida, tenta
 * mais uma vez mostrando o erro ao modelo. A IA só devolve dados: quem
 * decide o que salvar é a aplicação.
 */
export function generateJson<T>(model: Model, schema: z.ZodType<T>, messages: ChatMessage[], options: Options): Promise<T> {
  const jsonSchema = z.toJSONSchema(schema);

  return withFallback(model, options, async (m) => {
    let attempt = messages;
    for (let i = 0; i < 2; i++) {
      const raw = await run(m, attempt, options, jsonSchema);
      const parsed = schema.safeParse(parseJson(raw));
      if (parsed.success) return parsed.data;

      attempt = [
        ...messages,
        { role: "assistant", content: raw },
        {
          role: "user",
          content: `O JSON veio fora do formato: ${z.prettifyError(parsed.error)}\nResponda de novo apenas com o JSON válido.`,
        },
      ];
    }
    throw new Error("O modelo não retornou um JSON válido após 2 tentativas.");
  });
}

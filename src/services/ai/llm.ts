import axios from "axios";
import { z } from "zod";
import { env } from "@/lib/env";
import { ensureOllama } from "./ollama";
import type { ChatMessage } from "./types";

/**
 * Único ponto de contato com o modelo. Para usar outro servidor, mude
 * AI_PROVIDER/AI_BASE_URL/AI_MODEL no .env.local; para um provedor novo,
 * adicione um `case` em `buildRequest`.
 */
const headers: Record<string, string> = process.env.AI_API_KEY
  ? { Authorization: `Bearer ${process.env.AI_API_KEY}` }
  : {};

const http = axios.create({ baseURL: env.ai.baseUrl, timeout: env.ai.timeoutMs, headers });

/** Mantém o modelo carregado entre as falas do briefing. */
const KEEP_ALIVE = "30m";

interface ModelOptions {
  temperature?: number;
  maxTokens?: number;
  jsonSchema?: object;
  stream?: boolean;
  signal?: AbortSignal;
}

/** Caminho e corpo da chamada, conforme o provedor. */
function buildRequest(messages: ChatMessage[], { temperature = 0.2, maxTokens, jsonSchema, stream = false }: ModelOptions) {
  switch (env.ai.provider) {
    case "ollama":
      return {
        path: "/api/chat",
        body: {
          model: env.ai.model,
          messages,
          stream,
          think: false, // sem raciocínio estendido: mais rápido
          keep_alive: KEEP_ALIVE,
          ...(jsonSchema && { format: jsonSchema }),
          options: { temperature, num_ctx: env.ai.contextSize, ...(maxTokens && { num_predict: maxTokens }) },
        },
      };

    case "openai-compatible":
      // LM Studio, llama.cpp, vLLM...
      return {
        path: "/v1/chat/completions",
        body: {
          model: env.ai.model,
          messages,
          stream,
          temperature,
          ...(maxTokens && { max_tokens: maxTokens }),
          ...(jsonSchema && {
            response_format: { type: "json_schema", json_schema: { name: "resposta", schema: jsonSchema } },
          }),
        },
      };

    default:
      throw new Error(`AI_PROVIDER desconhecido: ${env.ai.provider}`);
  }
}

const offline = () => new Error(`IA indisponível em ${env.ai.baseUrl}. O Ollama está rodando?`);

async function callModel(messages: ChatMessage[], options: ModelOptions = {}, canStart = true): Promise<string> {
  const { path, body } = buildRequest(messages, options);
  try {
    const { data } = await http.post(path, body, { signal: options.signal });
    return String(data?.message?.content ?? data?.choices?.[0]?.message?.content ?? "");
  } catch (error) {
    if (axios.isAxiosError(error)) {
      if (error.code === "ECONNREFUSED") {
        // Desligado: liga o Ollama e tenta de novo, uma vez.
        if (canStart && (await ensureOllama())) return callModel(messages, options, false);
        throw offline();
      }
      const detail = error.response?.data?.error;
      throw new Error(`Erro na IA: ${typeof detail === "string" ? detail : (detail?.message ?? error.message)}`);
    }
    throw error;
  }
}

/** Texto livre (falas do briefing). */
export async function generateText(messages: ChatMessage[], options: Pick<ModelOptions, "temperature" | "maxTokens" | "signal"> = {}) {
  return (await callModel(messages, options)).replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

/** Texto em partes, conforme o modelo escreve (chat). */
export async function* streamText(
  messages: ChatMessage[],
  options: Pick<ModelOptions, "temperature" | "maxTokens"> & { signal?: AbortSignal } = {},
): AsyncGenerator<string> {
  const { path, body } = buildRequest(messages, { ...options, stream: true });

  const request = () =>
    fetch(new URL(path, env.ai.baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: options.signal,
    });

  let response: Response;
  try {
    response = await request().catch(async (error) => {
      const refused = error instanceof TypeError && !options.signal?.aborted;
      if (refused && (await ensureOllama())) return request();
      throw error;
    });
  } catch (error) {
    if (options.signal?.aborted) return;
    throw error instanceof TypeError ? offline() : error;
  }
  if (!response.ok || !response.body) throw new Error(`Erro na IA: ${response.status}`);

  // Ollama: um JSON por linha. Compatíveis com OpenAI: linhas "data: {...}".
  const decoder = new TextDecoder();
  let pending = "";
  for await (const bytes of response.body as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(bytes, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      const json = line.replace(/^data:\s*/, "").trim();
      if (!json.startsWith("{")) continue;
      const part = JSON.parse(json);
      const text = part.message?.content ?? part.choices?.[0]?.delta?.content;
      if (text) yield String(text);
    }
  }
}

function parseJson(raw: string): unknown {
  const cleaned = raw
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/^```(?:json)?\s*|\s*```$/g, "")
    .trim();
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
export async function generateJson<T>(
  schema: z.ZodType<T>,
  messages: ChatMessage[],
  options: Pick<ModelOptions, "temperature" | "maxTokens" | "signal"> = {},
): Promise<T> {
  const jsonSchema = z.toJSONSchema(schema);
  let attempt = messages;

  for (let i = 0; i < 2; i++) {
    const raw = await callModel(attempt, { ...options, jsonSchema });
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
}

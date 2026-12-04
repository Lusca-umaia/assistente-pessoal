import "server-only";
import axios from "axios";
import { env } from "@/lib/env";
import { ensureOllama } from "./ollama";
import { type Kind, LOCAL_TUNING } from "@/lib/ai/tuning";
import type { ChatMessage } from "@/@types/ai";

/** Modelo neste computador: Ollama ou um servidor compatível com a API da OpenAI. */

const headers: Record<string, string> = process.env.AI_API_KEY ? { Authorization: `Bearer ${process.env.AI_API_KEY}` } : {};

const http = axios.create({ baseURL: env.ai.baseUrl, timeout: env.ai.timeoutMs, headers });

/** Mantém o modelo carregado entre as falas do briefing. */
const KEEP_ALIVE = "30m";

interface LocalRequest {
  messages: ChatMessage[];
  kind: Kind;
  /** No lugar do padrão da tarefa. */
  temperature?: number;
  maxTokens?: number;
  jsonSchema?: object;
  signal?: AbortSignal;
}

/** Português gasta cerca de um token a cada 3 caracteres; a conta erra para mais, de propósito. */
const tokensOf = (text: string) => Math.ceil(text.length / 3) + 8;
const CUT = "\n[...]\n";
const MIN_CHARS = 400;

/**
 * O Ollama corta em silêncio o que passa do contexto, e some o começo: justo as
 * instruções. Aqui saem antes as mensagens mais antigas e, se ainda não couber,
 * o meio do maior texto.
 */
function fit(messages: ChatMessage[], reserved: number): ChatMessage[] {
  const budget = env.ai.contextSize - reserved;
  const total = (list: ChatMessage[]) => list.reduce((sum, m) => sum + tokensOf(m.content), 0);
  const kept = [...messages];
  while (total(kept) > budget) {
    const oldest = kept.findIndex((m) => m.role !== "system");
    if (oldest < 0 || oldest === kept.length - 1) break;
    kept.splice(oldest, 1);
  }
  const over = (total(kept) - budget) * 3;
  if (over <= 0) return kept;

  const longest = kept.reduce((best, m, i) => (m.content.length > kept[best].content.length ? i : best), 0);
  const { content } = kept[longest];
  const half = Math.floor(Math.max(MIN_CHARS, content.length - over - CUT.length) / 2);
  console.warn(`[ia] texto maior que o contexto (${env.ai.contextSize}): cortei ${content.length - half * 2} caracteres do meio.`);
  kept[longest] = { ...kept[longest], content: content.slice(0, half) + CUT + content.slice(-half) };
  return kept;
}

/** Caminho e corpo da chamada, conforme o provedor. */
function buildRequest(request: LocalRequest, stream: boolean) {
  const tuning = LOCAL_TUNING[request.kind];
  const { temperature = tuning.temperature, maxTokens = tuning.maxTokens, jsonSchema } = request;
  const messages = fit(request.messages, maxTokens);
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
          options: { temperature, repeat_penalty: tuning.repeatPenalty, num_ctx: env.ai.contextSize, num_predict: maxTokens },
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
          max_tokens: maxTokens,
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

export async function localText(request: LocalRequest, canStart = true): Promise<string> {
  const { path, body } = buildRequest(request, false);
  try {
    const { data } = await http.post(path, body, { signal: request.signal });
    return String(data?.message?.content ?? data?.choices?.[0]?.message?.content ?? "");
  } catch (error) {
    if (axios.isAxiosError(error)) {
      if (error.code === "ECONNREFUSED") {
        // Desligado: liga o Ollama e tenta de novo, uma vez.
        if (canStart && (await ensureOllama())) return localText(request, false);
        throw offline();
      }
      const detail = error.response?.data?.error;
      throw new Error(`Erro na IA: ${typeof detail === "string" ? detail : (detail?.message ?? error.message)}`);
    }
    throw error;
  }
}

export async function* localStream(input: LocalRequest): AsyncGenerator<string> {
  const { path, body } = buildRequest(input, true);
  const { signal } = input;

  // Em stream, pelo adaptador fetch do axios; sem prazo total, só o `signal`.
  const request = () =>
    http.post<ReadableStream<Uint8Array>>(path, body, { signal, responseType: "stream", adapter: "fetch", timeout: 0 });
  const refused = (error: unknown) => axios.isAxiosError(error) && !error.response && !signal?.aborted;

  let stream: ReadableStream<Uint8Array>;
  try {
    ({ data: stream } = await request().catch(async (error) => {
      if (refused(error) && (await ensureOllama())) return request();
      throw error;
    }));
  } catch (error) {
    if (refused(error)) throw offline();
    if (axios.isAxiosError(error) && error.response) throw new Error(`Erro na IA: ${error.response.status}`);
    throw error;
  }

  // Ollama: um JSON por linha. Compatíveis com OpenAI: linhas "data: {...}".
  const decoder = new TextDecoder();
  let pending = "";
  for await (const bytes of stream as unknown as AsyncIterable<Uint8Array>) {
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

import "server-only";
import axios, { type AxiosResponse } from "axios";
import { env } from "@/lib/env";
import { GEMINI_TUNING, type Kind, thinkingLevel } from "@/lib/ai/tuning";
import type { ChatMessage } from "@/@types/ai";

/**
 * Gemini pela Interactions API. Sempre com `store: false`: a conversa não fica
 * guardada no Google. Sem `temperature`, que os modelos atuais não aceitam mais.
 */

const API_REVISION = "2026-05-20";
const TIMEOUT_MS = 20_000;
/** Sobrecarregado ou lento: deixa o Gemini descansar em vez de fazer a pessoa esperar a cada pedido. */
const BREAK_MS = 90_000;
/** Espera curta que vale a pena para repetir; acima disso, falha logo. */
const MAX_RETRY_MS = 6_000;

interface GeminiRequest {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  kind: Kind;
  jsonSchema?: object;
  signal?: AbortSignal;
}

interface ApiError {
  code?: number | string;
  message?: string;
  status?: string;
  details?: { reason?: string; retryDelay?: string }[];
}

/** Interactions API. O adaptador fetch permite ler a resposta em stream; os erros são tratados em `call`. */
const geminiApi = axios.create({
  baseURL: `${env.gemini.baseUrl}/v1beta`,
  headers: { "Api-Revision": API_REVISION, "Content-Type": "application/json" },
  adapter: "fetch",
  validateStatus: () => true,
});

/** Pausas em vigor, por chave. No globalThis porque o Next carrega o arquivo mais de uma vez. */
const pauses = ((globalThis as unknown as { geminiPauses?: Map<string, { until: number; reason: string }> }).geminiPauses ??= new Map());

const QUOTA = "O Gemini atingiu o limite de uso da sua chave. Tente mais tarde ou veja os limites no Google AI Studio.";

class GeminiError extends Error {
  constructor(
    message: string,
    /** Quanto esperar antes de repetir; null se não adianta repetir. */
    readonly retryMs: number | null = null,
  ) {
    super(message);
  }
}

function explain(status: number, error: ApiError | undefined, model: string | null): GeminiError {
  const reasons = error?.details?.map((d) => d.reason) ?? [];
  if (reasons.includes("API_KEY_INVALID")) return new GeminiError("A chave do Gemini não é válida. Confira no Google AI Studio.");
  switch (status) {
    case 401:
    case 403:
      return new GeminiError("O Google recusou a chave do Gemini. Confira se ela está ativa no Google AI Studio.");
    case 402:
      return new GeminiError("Os créditos do Gemini acabaram. Veja a cobrança no Google AI Studio.");
    case 404:
      return new GeminiError(`O modelo ${model ?? "escolhido"} não está disponível para a sua chave. Escolha outro em Ajustes.`);
    case 429: {
      const delay = error?.details?.map((d) => d.retryDelay).find(Boolean);
      return new GeminiError(QUOTA, delay ? Number.parseFloat(delay) * 1000 : 30_000);
    }
    case 500:
    case 502:
    case 503:
    case 504:
      return new GeminiError("O Gemini está sobrecarregado agora.", 1500);
    default:
      return new GeminiError(`Erro no Gemini (${status})${error?.message ? `: ${error.message.slice(0, 200)}` : ""}.`);
  }
}

interface CallOptions {
  body?: object;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Devolve o corpo como stream, para ler aos poucos. */
  stream?: boolean;
}

async function call<T>(apiKey: string, path: string, model: string | null, { body, signal, timeoutMs = TIMEOUT_MS, stream = false }: CallOptions = {}): Promise<T> {
  // A cota é da chave inteira; a sobrecarga, só do modelo.
  for (const key of [apiKey, `${apiKey}:${model}`]) {
    const pause = pauses.get(key);
    if (pause && pause.until > Date.now()) throw new GeminiError(pause.reason);
  }
  const rest = (key: string, ms: number, reason: string) => pauses.set(key, { until: Date.now() + ms, reason });
  // O prazo vale para as duas tentativas juntas.
  const timeout = AbortSignal.timeout(timeoutMs);

  for (let attempt = 0; ; attempt++) {
    let response: AxiosResponse;
    try {
      response = await geminiApi.request({
        url: path,
        method: body ? "POST" : "GET",
        data: body,
        headers: { "x-goog-api-key": apiKey },
        responseType: stream ? "stream" : "json",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (!timeout.aborted) throw new GeminiError("Sem conexão com o Gemini. Confira a internet.");
      const slow = "O Gemini está demorando demais para responder.";
      rest(`${apiKey}:${model}`, BREAK_MS, slow);
      throw new GeminiError(slow);
    }
    if (response.status < 300) return response.data as T;

    const raw = stream ? await new Response(response.data as ReadableStream).json().catch(() => null) : response.data;
    // Os erros às vezes vêm dentro de uma lista.
    const failure = explain(response.status, (Array.isArray(raw) ? raw[0] : raw)?.error, model);
    if (failure.retryMs === null) throw failure;
    if (attempt > 0 || failure.retryMs > MAX_RETRY_MS) {
      if (response.status === 429) rest(apiKey, Math.max(failure.retryMs, 20_000), failure.message);
      else rest(`${apiKey}:${model}`, BREAK_MS, failure.message);
      throw failure;
    }
    await new Promise((resolve) => setTimeout(resolve, failure.retryMs!));
    if (signal?.aborted) throw failure;
  }
}

/**
 * Sem guardar a conversa no Google, reenviar as respostas dele exigiria as
 * assinaturas de raciocínio: por isso o histórico vai como texto.
 */
function toInput(messages: ChatMessage[]) {
  const turns = messages.filter((m) => m.role !== "system");
  const last = turns.at(-1)?.content ?? "";
  if (turns.length <= 1) return last;
  const before = turns.slice(0, -1).map((t) => `${t.role === "user" ? "Pessoa" : "Você"}: ${t.content}`);
  return `<conversa_ate_aqui>\n${before.join("\n\n")}\n</conversa_ate_aqui>\n\nResponda a esta mensagem:\n${last}`;
}

function toBody({ model, messages, kind, jsonSchema }: GeminiRequest, stream: boolean) {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const { thinking, maxOutput } = GEMINI_TUNING[kind];
  const level = thinkingLevel(model, thinking);
  return {
    model,
    store: false,
    ...(system && { system_instruction: system }),
    input: toInput(messages),
    generation_config: { max_output_tokens: maxOutput, ...(level && { thinking_level: level }) },
    ...(jsonSchema && { response_format: { type: "text", mime_type: "application/json", schema: jsonSchema } }),
    ...(stream && { stream: true }),
  };
}

interface Interaction {
  steps?: { type: string; content?: { type: string; text?: string }[] }[];
}

export async function geminiText(request: GeminiRequest): Promise<string> {
  const { steps = [] } = await call<Interaction>(request.apiKey, "interactions", request.model, {
    body: toBody(request, false),
    signal: request.signal,
    timeoutMs: GEMINI_TUNING[request.kind].timeoutMs,
  });
  const text = steps
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .map((c) => (c.type === "text" ? (c.text ?? "") : ""))
    .join("");
  if (!text.trim()) throw new GeminiError("O Gemini não devolveu uma resposta.");
  return text;
}

export async function* geminiStream(request: GeminiRequest): AsyncGenerator<string> {
  const body = await call<ReadableStream<Uint8Array> | null>(request.apiKey, "interactions?alt=sse", request.model, {
    body: toBody(request, true),
    signal: request.signal,
    timeoutMs: GEMINI_TUNING[request.kind].timeoutMs,
    stream: true,
  });
  if (!body) throw new GeminiError("O Gemini não devolveu uma resposta.");

  const decoder = new TextDecoder();
  let pending = "";
  for await (const bytes of body as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(bytes, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (!data.startsWith("{")) continue;
      const event = JSON.parse(data) as { event_type?: string; delta?: { type?: string; text?: string }; error?: ApiError };
      if (event.event_type === "error") throw new GeminiError(event.error?.message ?? "O Gemini interrompeu a resposta.");
      if (event.event_type === "step.delta" && event.delta?.type === "text" && event.delta.text) yield event.delta.text;
    }
  }
}

export interface GeminiModel {
  id: string;
  label: string;
  /** Para que serve, quando conhecido. */
  hint: string | null;
}

/** Em ordem de recomendação para este uso. Os preços e planos são os da documentação de nov/2026. */
const KNOWN: [RegExp, string][] = [
  [/^gemini-3\.5-flash-lite$/, "Padrão: o mais rápido e barato, com plano grátis"],
  [/^gemini-4-hydrogen$/, "Mais capaz, com plano grátis"],
  [/^gemini-3\.8-flash$/, "Geração anterior, com plano grátis"],
  [/^gemini-4-neon$/, "Raciocínio mais profundo, só no plano pago"],
  [/^gemini-4-carbon$/, "O mais capaz e mais lento, só no plano pago"],
];
const NOT_TEXT = /image|tts|live|audio|embed|robotics|computer|transcribe|omni|native|video|research|customtools/;

/** Modelos de texto que a chave enxerga. Serve também para conferir a chave. */
export async function listGeminiModels(apiKey: string): Promise<GeminiModel[]> {
  const { models = [] } = await call<{ models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] }>(
    apiKey,
    "models?pageSize=200",
    null,
  );
  const rank = (id: string) => {
    const index = KNOWN.findIndex(([pattern]) => pattern.test(id));
    return index < 0 ? KNOWN.length : index;
  };
  return models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => ({ id: m.name.replace(/^models\//, ""), label: m.displayName ?? m.name }))
    .filter((m) => /^gemini-\d/.test(m.id) && !NOT_TEXT.test(m.id))
    .sort((a, b) => rank(a.id) - rank(b.id) || b.id.localeCompare(a.id))
    .map((m) => ({ ...m, hint: KNOWN.find(([pattern]) => pattern.test(m.id))?.[1] ?? null }));
}

/** Uma resposta curta de verdade, para saber se a chave pode usar o modelo. */
export async function testGemini(apiKey: string, model: string) {
  pauses.delete(apiKey);
  pauses.delete(`${apiKey}:${model}`);
  await geminiText({ apiKey, model, kind: "narrar", messages: [{ role: "user", content: "Responda apenas: ok" }] });
}

/** O modelo existe para esta chave? Não gasta cota de geração. */
export async function checkGemini(apiKey: string, model: string) {
  const { displayName } = await call<{ displayName?: string }>(apiKey, `models/${encodeURIComponent(model)}`, model);
  return displayName ?? model;
}

import axios from "axios";
import { z } from "zod";
import { env } from "@/lib/env";
import type { ChatMessage } from "./types";

/**
 * Único ponto de contato com o modelo. Para usar outro servidor, mude
 * AI_PROVIDER/AI_BASE_URL/AI_MODEL no .env.local; para um provedor novo,
 * adicione um `case` em `callModel`.
 */
const http = axios.create({
  baseURL: env.ai.baseUrl,
  timeout: env.ai.timeoutMs,
  headers: process.env.AI_API_KEY ? { Authorization: `Bearer ${process.env.AI_API_KEY}` } : {},
});

async function callModel(messages: ChatMessage[], jsonSchema: object): Promise<string> {
  try {
    switch (env.ai.provider) {
      case "ollama": {
        const { data } = await http.post("/api/chat", {
          model: env.ai.model,
          messages,
          stream: false,
          think: false, // sem raciocínio estendido: mais rápido para extração
          format: jsonSchema,
          options: { temperature: 0.2, num_ctx: env.ai.contextSize },
        });
        return String(data?.message?.content ?? "");
      }

      case "openai-compatible": {
        // LM Studio, llama.cpp, vLLM...
        const { data } = await http.post("/v1/chat/completions", {
          model: env.ai.model,
          messages,
          temperature: 0.2,
          response_format: { type: "json_schema", json_schema: { name: "resposta", schema: jsonSchema } },
        });
        return String(data?.choices?.[0]?.message?.content ?? "");
      }

      default:
        throw new Error(`AI_PROVIDER desconhecido: ${env.ai.provider}`);
    }
  } catch (error) {
    if (axios.isAxiosError(error)) {
      if (error.code === "ECONNREFUSED") {
        throw new Error(`IA indisponível em ${env.ai.baseUrl}. O Ollama está rodando?`);
      }
      const detail = error.response?.data?.error;
      throw new Error(`Erro na IA: ${typeof detail === "string" ? detail : (detail?.message ?? error.message)}`);
    }
    throw error;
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
export async function generateJson<T>(schema: z.ZodType<T>, messages: ChatMessage[]): Promise<T> {
  const jsonSchema = z.toJSONSchema(schema);
  let attempt = messages;

  for (let i = 0; i < 2; i++) {
    const raw = await callModel(attempt, jsonSchema);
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

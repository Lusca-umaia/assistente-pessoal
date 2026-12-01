/**
 * Ajustes de cada modelo por tipo de tarefa, em um lugar só.
 * Quem chama diz o que quer fazer; aqui se decide como.
 */

/**
 * - classificar: escolher entre opções
 * - extrair: tirar dados de um texto, em JSON
 * - narrar: falar fatos sem mudar nada
 * - criar: texto com alguma liberdade
 * - roteirizar: várias falas ligadas, em JSON
 * - planejar: propor mudanças em tarefas, em JSON
 * - responder: resposta baseada em um contexto
 * - conversar: papo livre
 * - analisar: texto longo, com raciocínio
 */
export type Kind = "classificar" | "extrair" | "narrar" | "criar" | "roteirizar" | "planejar" | "responder" | "conversar" | "analisar";

// --- Modelo local ---------------------------------------------------------------------

export interface LocalTuning {
  temperature: number;
  /** Leve, só em texto livre: em JSON, punir repetição quebra as chaves. */
  repeatPenalty: number;
  /** Sem limite, um modelo pequeno às vezes não para de escrever. */
  maxTokens: number;
}

/** `top_p` e `top_k` ficam os do próprio modelo, que já vêm os recomendados para ele. */
export const LOCAL_TUNING: Record<Kind, LocalTuning> = {
  classificar: { temperature: 0, repeatPenalty: 1, maxTokens: 120 },
  extrair: { temperature: 0.1, repeatPenalty: 1, maxTokens: 900 },
  narrar: { temperature: 0.3, repeatPenalty: 1.05, maxTokens: 260 },
  criar: { temperature: 0.7, repeatPenalty: 1.05, maxTokens: 260 },
  roteirizar: { temperature: 0.5, repeatPenalty: 1, maxTokens: 1500 },
  planejar: { temperature: 0, repeatPenalty: 1, maxTokens: 700 },
  responder: { temperature: 0.3, repeatPenalty: 1.05, maxTokens: 320 },
  conversar: { temperature: 0.7, repeatPenalty: 1.05, maxTokens: 320 },
  analisar: { temperature: 0.2, repeatPenalty: 1, maxTokens: 2500 },
};

// --- Gemini -----------------------------------------------------------------------------

/** Quanto o modelo raciocina antes de responder; "padrao" deixa o do próprio modelo. */
export type Thinking = "minimo" | "baixo" | "medio" | "padrao";

export interface GeminiTuning {
  thinking: Thinking;
  /** Conta o raciocínio junto: folgado de propósito, para não cortar a resposta. */
  maxOutput: number;
  /** Quanto vale esperar antes de passar a vez ao modelo reserva. */
  timeoutMs: number;
}

/** Sem temperatura: os modelos atuais ignoram e os próximos vão recusar. O controle é o raciocínio. */
export const GEMINI_TUNING: Record<Kind, GeminiTuning> = {
  classificar: { thinking: "minimo", maxOutput: 4096, timeoutMs: 12_000 },
  extrair: { thinking: "baixo", maxOutput: 16_384, timeoutMs: 45_000 },
  narrar: { thinking: "baixo", maxOutput: 8192, timeoutMs: 20_000 },
  criar: { thinking: "medio", maxOutput: 16_384, timeoutMs: 30_000 },
  roteirizar: { thinking: "baixo", maxOutput: 16_384, timeoutMs: 35_000 },
  planejar: { thinking: "baixo", maxOutput: 8192, timeoutMs: 30_000 },
  responder: { thinking: "baixo", maxOutput: 8192, timeoutMs: 30_000 },
  conversar: { thinking: "baixo", maxOutput: 8192, timeoutMs: 30_000 },
  analisar: { thinking: "padrao", maxOutput: 32_768, timeoutMs: 150_000 },
};

/** O nome que o Gemini usa, só com níveis que o modelo aceita. */
export function thinkingLevel(model: string, thinking: Thinking) {
  if (thinking === "padrao") return undefined;
  // "minimal" só existe nos Flash-Lite a partir da versão 3; o Pro 3 não tem "medium".
  if (thinking === "minimo") return /flash-lite/.test(model) && !/^gemini-2/.test(model) ? "minimal" : "low";
  if (thinking === "medio") return /^gemini-3-pro/.test(model) ? "low" : "medium";
  return "low";
}

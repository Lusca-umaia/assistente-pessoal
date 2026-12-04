import { env } from "@/lib/env";

/**
 * O que muda conforme o modelo. As seções consultam este perfil em vez de
 * perguntar "é o Gemini?": um provedor novo só precisa escolher um perfil.
 */
export interface ModelProfile {
  id: "compacto" | "amplo";
  chat: {
    /** Mensagens anteriores que o modelo recebe. */
    turns: number;
    sentences: number;
    words: number;
    /** Tamanho de cada matéria ou e-mail lido para responder. */
    sourceChars: number;
    /** Tamanho de todo o material junto. */
    contextChars: number;
    /** Pode completar a resposta com o que já sabe, avisando que fez isso. */
    ownKnowledge: boolean;
  };
  triage: {
    /** Não lidos que entram na triagem. */
    emails: number;
    /** Quantos por pedido. */
    batch: number;
    bodyChars: number;
  };
  /** Escreve a apresentação como uma fala só, ligando os assuntos. Um modelo pequeno inventa causas para ligá-los. */
  weaves: boolean;
  /** Aprende o tom quase só por conversas de exemplo; os maiores seguem critérios e variam mais. */
  needsExamples: boolean;
  /** Corrige por regra as escolhas de fonte que um modelo pequeno erra. */
  needsRouteFixes: boolean;
  /** Quantas mudanças em tarefas pode propor de uma vez. */
  planActions: number;
  /** Transcrições maiores que isso são analisadas por partes. */
  chunkChars: number;
}

/** Modelo local, de poucos bilhões de parâmetros: um pedido por vez, curto e simples. */
export const COMPACT: ModelProfile = {
  id: "compacto",
  chat: { turns: 8, sentences: 4, words: 80, sourceChars: 2500, contextChars: 9000, ownKnowledge: false },
  triage: { emails: 20, batch: 1, bodyChars: 1000 },
  weaves: false,
  needsExamples: true,
  needsRouteFixes: true,
  planActions: 3,
  chunkChars: env.ai.maxChunkChars,
};

/** Modelo grande na nuvem: contexto longo, mas com limite de pedidos por minuto. */
export const LARGE: ModelProfile = {
  id: "amplo",
  chat: { turns: 24, sentences: 6, words: 130, sourceChars: 12_000, contextChars: 80_000, ownKnowledge: true },
  triage: { emails: 40, batch: 10, bodyChars: 4000 },
  weaves: true,
  needsExamples: false,
  needsRouteFixes: false,
  planActions: 8,
  chunkChars: 400_000,
};

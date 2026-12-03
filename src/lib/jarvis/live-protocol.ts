/** O que o servidor e o navegador combinam sobre a conversa ao vivo. */

export const LIVE_MODEL = "gemini-3.8-live";

/** Marca o texto que o Jarvis só lê: a apresentação, já escrita. */
export const READ_PREFIX = "LEIA:";

/** As funções que o Gemini pode chamar na conversa ao vivo. */
export const LIVE_TOOLS = {
  command: "executar_comando",
  consult: "consultar_central",
  create: "criar_tarefa",
  edit: "editar_tarefa",
  remove: "apagar_tarefa",
  complete: "concluir_tarefa",
  postpone: "adiar_tarefa",
} as const;

export type LiveToolName = (typeof LIVE_TOOLS)[keyof typeof LIVE_TOOLS];

/** Uma função, no formato da API do Gemini Live. */
export interface LiveFunction {
  name: LiveToolName;
  description: string;
  parameters: {
    type: "OBJECT";
    properties: Record<string, { type: "STRING" | "INTEGER"; description: string; enum?: string[] }>;
    required: string[];
  };
}

import { z } from "zod";

const text = z.string().trim();
const list = z.array(text).default([]);

/** Resposta esperada da IA ao analisar uma reunião. */
export const meetingAnalysisSchema = z.object({
  summary: text.min(1).describe("Resumo da reunião do ponto de vista do usuário"),
  topics: list.describe("Principais assuntos discutidos"),
  decisions: list.describe("Decisões tomadas"),
  myTasks: z
    .array(
      z.object({
        description: text.min(1).describe("O que o usuário precisa fazer"),
        dueDate: text.nullable().describe("Prazo YYYY-MM-DD, se mencionado"),
      }),
    )
    .default([])
    .describe("Somente tarefas atribuídas ao usuário ou assumidas por ele"),
  pendingItems: list.describe(
    "Pendências que afetam o usuário: o que ele aguarda de outros, dúvidas em aberto, bloqueios",
  ),
});

export type MeetingAnalysis = z.infer<typeof meetingAnalysisSchema>;

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Dados do pré-cadastro usados para personalizar as respostas. */
export interface UserProfile {
  displayName: string | null;
  nicknames: string | null;
  role: string | null;
  team: string | null;
  area: string | null;
  projects: string | null;
  summaryDetail: string;
  workStart: string;
  workEnd: string;
}

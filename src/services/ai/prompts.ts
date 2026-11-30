import { formatDayLong } from "@/lib/date";
import { generateJson } from "./llm";
import type { Model } from "./model";
import {
  dailySuggestionSchema,
  meetingAnalysisSchema,
  type MeetingAnalysis,
  type UserProfile,
} from "./types";

/** Descreve o usuário para a IA, a partir do pré-cadastro. */
export function describeUser(p: UserProfile) {
  return [
    `Nome: ${p.displayName ?? "não informado"}`,
    p.nicknames && `Também é chamado de: ${p.nicknames}`,
    p.role && `Cargo: ${p.role}`,
    p.team && `Time: ${p.team}`,
    p.area && `Área: ${p.area}`,
    p.projects && `Projetos e responsabilidades: ${p.projects}`,
    `Horário de trabalho: ${p.workStart} às ${p.workEnd}`,
  ]
    .filter(Boolean)
    .join("\n");
}

const detailRule = (p: UserProfile) =>
  p.summaryDetail === "detalhado"
    ? "Faça um resumo detalhado, de 6 a 10 frases."
    : "Faça um resumo curto, de 2 a 4 frases.";

// --- Análise de reunião ------------------------------------------------------

function meetingSystem(p: UserProfile) {
  return `Você é o assistente pessoal da pessoa descrita abaixo e analisa transcrições de reuniões das quais ela participou.

<usuario>
${describeUser(p)}
</usuario>

Regras:
- Responda em português do Brasil, somente com o JSON pedido.
- Escreva do ponto de vista do usuário, destacando o que importa para ele (cargo, time e projetos).
- ${detailRule(p)}
- Em "myTasks", inclua APENAS tarefas atribuídas ao usuário (pelo nome ou apelidos) ou que ele mesmo assumiu. Ignore tarefas de outras pessoas.
- Em "pendingItems", inclua só o que afeta o usuário: o que ele aguarda de outros, dúvidas em aberto e bloqueios.
- Em "dueDate", calcule a partir da data da reunião só quando o dia foi dito com clareza ("sexta", "dia 10"); na dúvida, use null.
- Use apenas o que está na transcrição; não invente nomes, prazos ou decisões. Na dúvida, deixe a lista vazia.`;
}

/** Divide textos longos em partes, quebrando em linhas. */
function chunk(text: string, size: number) {
  const parts: string[] = [];
  let current = "";
  for (const line of text.split("\n")) {
    if (current && current.length + line.length > size) {
      parts.push(current);
      current = "";
    }
    current += line.slice(0, size) + "\n";
  }
  if (current.trim()) parts.push(current);
  return parts;
}

interface MeetingInfo {
  title: string;
  date: string;
  participants: string[];
}

export async function analyzeMeeting(model: Model, profile: UserProfile, meeting: MeetingInfo, transcript: string) {
  const header = `Reunião: ${meeting.title}\nData: ${formatDayLong(meeting.date)} (${meeting.date})\nParticipantes: ${meeting.participants.join(", ") || "não informado"}`;
  const system = { role: "system" as const, content: meetingSystem(profile) };
  const parts = chunk(transcript, model.profile.chunkChars);

  const analyze = (content: string, label = "") =>
    generateJson(
      model,
      meetingAnalysisSchema,
      [system, { role: "user", content: `${header}${label}\n\n<transcricao>\n${content}\n</transcricao>` }],
      { kind: "analisar", background: true },
    );

  if (parts.length === 1) return analyze(parts[0]);

  // Transcrição longa: analisa por partes e consolida.
  const partials: MeetingAnalysis[] = [];
  for (const [i, part] of parts.entries()) {
    partials.push(await analyze(part, `\n(Parte ${i + 1} de ${parts.length})`));
  }

  return generateJson(model, meetingAnalysisSchema, [
    system,
    {
      role: "user",
      content: `${header}\n\nA transcrição foi analisada em ${parts.length} partes. Consolide as análises abaixo em uma só, sem repetições:\n\n${JSON.stringify(partials, null, 2)}`,
    },
  ], { kind: "analisar", background: true });
}

// --- Sugestão do dia ----------------------------------------------------------

export interface DailyInput {
  date: string;
  weekday: string;
  agenda: { time: string; title: string }[];
  conflicts: string[];
  previousMeetings: { title: string; summary: string; decisions: string[]; pendingItems: string[] }[];
  openTasks: { description: string; dueDate: string | null; meeting: string | null }[];
  notes: string | null;
}

export function suggestDay(model: Model, profile: UserProfile, input: DailyInput) {
  return generateJson(model, dailySuggestionSchema, [
    {
      role: "system",
      content: `Você é o assistente pessoal de produtividade da pessoa descrita abaixo.

<usuario>
${describeUser(profile)}
</usuario>

Monte uma sugestão de organização do dia, falando diretamente com o usuário (use "você").
Considere o horário de trabalho dele, os projetos que acompanha e as observações que ele escreveu.
Responda em português do Brasil, somente com o JSON pedido. Use apenas os dados fornecidos.`,
    },
    {
      role: "user",
      content: `Hoje é ${input.weekday} (${input.date}).

${JSON.stringify(
  {
    agenda: input.agenda,
    conflitosDeAgenda: input.conflicts,
    reunioesAnteriores: input.previousMeetings,
    minhasTarefasEmAberto: input.openTasks,
    minhasObservacoes: input.notes,
  },
  null,
  2,
)}`,
    },
  ], { kind: "analisar", background: true });
}

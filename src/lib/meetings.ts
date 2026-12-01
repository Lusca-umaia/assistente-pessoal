import type { Prisma } from "@/generated/prisma/client";
import { participantNames } from "./agenda";
import { formatTime } from "./date";

/** Relações carregadas junto com a reunião para exibição. */
export const meetingInclude = {
  transcripts: { select: { id: true, title: true, webLink: true }, orderBy: { id: "asc" } },
  tasks: { orderBy: { id: "asc" } },
} satisfies Prisma.MeetingInclude;

type MeetingWithRelations = Prisma.MeetingGetPayload<{ include: typeof meetingInclude }>;

export interface TaskView {
  id: number;
  description: string;
  dueDate: string | null;
  done: boolean;
  meetingTitle?: string | null;
}

/**
 * Em que pé está a reunião, e portanto qual é o próximo passo:
 * - agendada: ainda não aconteceu
 * - sem-transcricao: já terminou, mas não achamos a transcrição no Drive
 * - sem-resumo: a transcrição está aqui; falta gerar o resumo
 * - resumida: pronta
 */
export type MeetingStatus = "agendada" | "sem-transcricao" | "sem-resumo" | "resumida";

export function meetingStatus(m: { endAt: Date; summary: string | null; transcripts: unknown[] }): MeetingStatus {
  if (m.summary) return "resumida";
  if (m.endAt > new Date()) return "agendada";
  return m.transcripts.length > 0 ? "sem-resumo" : "sem-transcricao";
}

export interface MeetingView {
  id: number;
  status: MeetingStatus;
  title: string;
  date: string;
  time: string; // "10:00–11:00" ou "Dia todo"
  allDay: boolean;
  ended: boolean;
  participants: string[];
  meetLink: string | null;
  summary: string | null;
  topics: string[];
  decisions: string[];
  pendingItems: string[];
  analysisModel: string | null;
  transcripts: { id: number; title: string; webLink: string | null }[];
  tasks: TaskView[];
}

/** Converte a reunião do banco para o formato da tela (datas já formatadas). */
export function toMeetingView(m: MeetingWithRelations): MeetingView {
  return {
    id: m.id,
    status: meetingStatus(m),
    title: m.title,
    date: m.date,
    time: m.allDay ? "Dia todo" : `${formatTime(m.startAt)}–${formatTime(m.endAt)}`,
    allDay: m.allDay,
    ended: m.endAt <= new Date(),
    participants: participantNames(m.participants),
    meetLink: m.meetLink,
    summary: m.summary,
    topics: (m.topics as string[] | null) ?? [],
    decisions: (m.decisions as string[] | null) ?? [],
    pendingItems: (m.pendingItems as string[] | null) ?? [],
    analysisModel: m.analysisModel,
    transcripts: m.transcripts,
    tasks: m.tasks.map(({ id, description, dueDate, done }) => ({ id, description, dueDate, done })),
  };
}

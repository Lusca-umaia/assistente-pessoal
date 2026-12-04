import type { Prisma } from "@/generated/prisma/client";
import { participantNames } from "@/utils/agenda";
import { formatTime } from "@/utils/date";

/** Relações carregadas junto com a reunião para exibição. */
export const meetingInclude = {
  transcripts: { select: { id: true, title: true, webLink: true }, orderBy: { id: "asc" } },
  tasks: { orderBy: { id: "asc" } },
} satisfies Prisma.MeetingInclude;

type MeetingWithRelations = Prisma.MeetingGetPayload<{ include: typeof meetingInclude }>;

/**
 * Reunião de verdade: da agenda principal ou com link do Meet. Os eventos das outras
 * agendas (aula, treino, rotina) ocupam o horário, mas não vão para Reuniões nem atrás
 * de transcrição.
 */
export const isMeeting = (m: { calendar: string | null; meetLink: string | null }) => m.calendar === null || m.meetLink !== null;
export const meetingsOnly = { OR: [{ calendar: null }, { meetLink: { not: null } }] } satisfies Prisma.MeetingWhereInput;

export interface TaskView {
  id: number;
  description: string;
  dueDate: string | null;
  done: boolean;
  meetingTitle?: string | null;
}

export interface MeetingView {
  id: number;
  title: string;
  date: string;
  time: string; // "10:00–11:00" ou "Dia todo"
  allDay: boolean;
  ended: boolean;
  participants: string[];
  meetLink: string | null;
  /** Nome da agenda de onde veio; null: a principal. */
  calendar: string | null;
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
    title: m.title,
    date: m.date,
    time: m.allDay ? "Dia todo" : `${formatTime(m.startAt)}–${formatTime(m.endAt)}`,
    allDay: m.allDay,
    ended: m.endAt <= new Date(),
    participants: participantNames(m.participants),
    meetLink: m.meetLink,
    calendar: m.calendar,
    summary: m.summary,
    topics: (m.topics as string[] | null) ?? [],
    decisions: (m.decisions as string[] | null) ?? [],
    pendingItems: (m.pendingItems as string[] | null) ?? [],
    analysisModel: m.analysisModel,
    transcripts: m.transcripts,
    tasks: m.tasks.map(({ id, description, dueDate, done }) => ({ id, description, dueDate, done })),
  };
}

import type { Meeting } from "@/generated/prisma/client";
import { day, formatTime, previousBusinessDay, toDateKey, today as getToday } from "@/utils/date";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import type { UpcomingEvent } from "@/lib/focus/closing";
import { getCalendars } from "@/lib/integrations/settings";
import { getGoogleClient } from "@/services/google/auth";
import { listEvents } from "@/services/google/calendar";
import type { CalendarEvent } from "@/@types/google";
import type { Auth } from "googleapis";

/** Onde a agenda fica guardada por alguns minutos (src/utils/cache.ts). */
export const agendaKey = (userId: number) => ["agenda", userId] as const;

/** Eventos que não são compromissos. */
const IGNORED_EVENT_TYPES = ["workingLocation", "birthday"];
const isCommitment = (e: CalendarEvent) =>
  e.status !== "cancelled" && e.selfResponse !== "declined" && !IGNORED_EVENT_TYPES.includes(e.eventType ?? "");

/** Evento com o nome da agenda de onde veio; null: a principal. */
type SourcedEvent = CalendarEvent & { calendar: string | null };

/**
 * Compromissos de todas as agendas escolhidas em Ajustes. Uma agenda que sumiu ou não
 * respondeu fica de fora; a principal, não: sem ela, a atualização falha.
 */
async function listChosen(userId: number, auth: Auth.OAuth2Client, timeMin: string, timeMax: string): Promise<SourcedEvent[]> {
  const calendars = await getCalendars(userId);
  const results = await Promise.allSettled(calendars.map((c) => listEvents(auth, timeMin, timeMax, env.timeZone, c.id)));
  const events = new Map<string, SourcedEvent>();
  results.forEach((result, i) => {
    const { primary, name } = calendars[i];
    if (result.status === "rejected") {
      if (primary) throw result.reason;
      console.warn(`[agenda] ${name}:`, result.reason instanceof Error ? result.reason.message : result.reason);
      return;
    }
    for (const event of result.value.filter(isCommitment)) {
      // O mesmo convite pode estar em duas agendas: vale o da principal.
      if (!events.has(event.id) || primary) events.set(event.id, { ...event, calendar: primary ? null : name });
    }
  });
  return [...events.values()].sort((a, b) => a.start.localeCompare(b.start));
}

/** Compromissos dos próximos dias, só para consulta: não ficam guardados no histórico. */
export async function listUpcoming(userId: number, days: number): Promise<UpcomingEvent[]> {
  const auth = await getGoogleClient(userId);
  const tomorrow = day(getToday()).add(1, "day").startOf("day");
  const events = await listChosen(userId, auth, tomorrow.format(), tomorrow.add(days, "day").format());

  return events.map((e) => ({
    title: e.title,
    date: e.allDay ? e.start : toDateKey(e.start),
    time: e.allDay ? null : formatTime(e.start),
    minutes: e.allDay ? 0 : Math.round((Date.parse(e.end) - Date.parse(e.start)) / 60_000),
  }));
}

function saveMeeting(userId: number, event: SourcedEvent, today: string) {
  // Dia inteiro com vários dias aparece hoje enquanto estiver ativo.
  const date = !event.allDay
    ? toDateKey(event.start)
    : event.start <= today && today < event.end
      ? today
      : event.start;

  const data = {
    title: event.title,
    description: event.description,
    startAt: event.allDay ? day(event.start).toDate() : new Date(event.start),
    endAt: event.allDay ? day(event.end).toDate() : new Date(event.end),
    allDay: event.allDay,
    date,
    participants: event.attendees,
    meetLink: event.meetLink,
    htmlLink: event.htmlLink,
    calendar: event.calendar,
  };

  return prisma.meeting.upsert({
    where: { userId_googleEventId: { userId, googleEventId: event.id } },
    create: { userId, googleEventId: event.id, ...data },
    update: data,
  });
}

/** Traz a agenda do último dia útil até hoje (rápido: só o Calendar, sem IA). */
export async function refreshAgenda(userId: number) {
  const auth = await getGoogleClient(userId);
  const today = getToday();
  const from = previousBusinessDay(today);

  const events = await listChosen(userId, auth, day(from).startOf("day").format(), day(today).add(1, "day").startOf("day").format());

  const meetings: { meeting: Meeting; event: CalendarEvent }[] = [];
  for (const event of events) {
    meetings.push({ meeting: await saveMeeting(userId, event, today), event });
  }

  // Remove o que foi cancelado/recusado desde a última atualização.
  await prisma.meeting.deleteMany({
    where: { userId, date: { gte: from, lte: today }, googleEventId: { notIn: events.map((e) => e.id) } },
  });

  return { auth, meetings };
}

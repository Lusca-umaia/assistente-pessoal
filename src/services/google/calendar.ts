import { google, type Auth, type calendar_v3 } from "googleapis";
import type { CalendarEvent } from "./types";

/** Evento do Google no formato usado pela aplicação. */
function toCalendarEvent(ev: calendar_v3.Schema$Event): CalendarEvent {
  return {
    id: ev.id ?? "",
    title: ev.summary ?? "(sem título)",
    description: ev.description ?? null,
    start: ev.start?.dateTime ?? ev.start?.date ?? "",
    end: ev.end?.dateTime ?? ev.end?.date ?? "",
    allDay: !ev.start?.dateTime,
    status: ev.status ?? null,
    eventType: ev.eventType ?? null,
    selfResponse: ev.attendees?.find((a) => a.self)?.responseStatus ?? null,
    attendees: (ev.attendees ?? [])
      .filter((a) => !a.resource) // ignora salas
      .map((a) => ({ name: a.displayName ?? null, email: a.email ?? null })),
    meetLink: ev.hangoutLink ?? null,
    htmlLink: ev.htmlLink ?? null,
    attachments: (ev.attachments ?? [])
      .filter((a) => a.fileId)
      .map((a) => ({
        fileId: a.fileId!,
        title: a.title ?? "Anexo",
        mimeType: a.mimeType ?? null,
      })),
  };
}

/** Um evento da agenda principal, pelo id (traz os anexos com a transcrição). */
export async function getEvent(auth: Auth.OAuth2Client, eventId: string): Promise<CalendarEvent> {
  const { data } = await google.calendar({ version: "v3", auth }).events.get({ calendarId: "primary", eventId });
  return toCalendarEvent(data);
}

/** Eventos da agenda principal entre dois instantes (ISO). */
export async function listEvents(
  auth: Auth.OAuth2Client,
  timeMin: string,
  timeMax: string,
  timeZone: string,
): Promise<CalendarEvent[]> {
  const calendar = google.calendar({ version: "v3", auth });
  const events: CalendarEvent[] = [];
  let pageToken: string | undefined;

  do {
    const { data } = await calendar.events.list({
      calendarId: "primary",
      timeMin,
      timeMax,
      timeZone,
      singleEvents: true, // expande eventos recorrentes
      orderBy: "startTime",
      maxResults: 250,
      pageToken,
    });

    for (const ev of data.items ?? []) {
      if (!ev.id) continue;

      events.push(toCalendarEvent(ev));
    }

    pageToken = data.nextPageToken ?? undefined;
  } while (pageToken);

  return events;
}

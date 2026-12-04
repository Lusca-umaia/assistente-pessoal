import "server-only";
import { google, type Auth } from "googleapis";
import type { CalendarEvent } from "@/@types/google";

/** Uma agenda que a pessoa vê no Google Agenda. */
export interface CalendarInfo {
  id: string;
  name: string;
  primary: boolean;
}

/** As agendas da conta: a principal, as criadas pela pessoa e as que ela assina. */
export async function listCalendars(auth: Auth.OAuth2Client): Promise<CalendarInfo[]> {
  const calendar = google.calendar({ version: "v3", auth });
  const items: CalendarInfo[] = [];
  let pageToken: string | undefined;
  do {
    const { data } = await calendar.calendarList.list({ maxResults: 250, pageToken, showHidden: false });
    for (const c of data.items ?? []) {
      if (!c.id || c.deleted) continue;
      items.push({ id: c.id, name: c.summaryOverride ?? c.summary ?? c.id, primary: c.primary === true });
    }
    pageToken = data.nextPageToken ?? undefined;
  } while (pageToken);
  // A principal primeiro; depois, por nome.
  return items.sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name, "pt-BR"));
}

/** Eventos de uma agenda (a principal, se não disser qual) entre dois instantes (ISO). */
export async function listEvents(
  auth: Auth.OAuth2Client,
  timeMin: string,
  timeMax: string,
  timeZone: string,
  calendarId = "primary",
): Promise<CalendarEvent[]> {
  const calendar = google.calendar({ version: "v3", auth });
  const events: CalendarEvent[] = [];
  let pageToken: string | undefined;

  do {
    const { data } = await calendar.events.list({
      calendarId,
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

      events.push({
        id: ev.id,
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
      });
    }

    pageToken = data.nextPageToken ?? undefined;
  } while (pageToken);

  return events;
}

/** Chamada leve, só para saber se o serviço responde. */
export async function pingCalendar(auth: Auth.OAuth2Client) {
  await google.calendar({ version: "v3", auth }).calendars.get({ calendarId: "primary" });
}

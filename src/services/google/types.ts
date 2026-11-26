export interface CalendarAttachment {
  fileId: string;
  title: string;
  mimeType: string | null;
}

export interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  start: string; // ISO (com horário) ou YYYY-MM-DD (dia inteiro)
  end: string;
  allDay: boolean;
  status: string | null;
  eventType: string | null;
  selfResponse: string | null; // resposta do usuário ao convite
  attendees: { name: string | null; email: string | null }[];
  meetLink: string | null;
  htmlLink: string | null;
  attachments: CalendarAttachment[];
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string | null;
  webViewLink: string | null;
}

export interface GoogleProfile {
  googleId: string;
  email: string;
  name: string | null;
  picture: string | null;
}

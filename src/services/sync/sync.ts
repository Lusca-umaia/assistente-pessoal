import { createHash } from "node:crypto";
import type { Auth } from "googleapis";
import type { Meeting, SyncRun, User } from "@/generated/prisma/client";
import { findConflicts, participantNames } from "@/lib/agenda";
import {
  day,
  formatDayLong,
  formatTime,
  previousBusinessDay,
  toDateKey,
  today as getToday,
} from "@/lib/date";
import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { getModel } from "@/services/ai/model";
import { analyzeMeeting, suggestDay } from "@/services/ai/prompts";
import type { UserProfile } from "@/services/ai/types";
import { getGoogleClient } from "@/services/google/auth";
import { getSettings } from "@/services/integrations/settings";
import { getNotionConfig } from "@/services/notion/client";
import { syncNotionTasks } from "@/services/notion/sync";
import { listEvents } from "@/services/google/calendar";
import { exportDocumentText, getFile, GOOGLE_DOC_MIME, searchDocuments } from "@/services/google/drive";
import type { CalendarEvent, DriveFile } from "@/services/google/types";
import type { UpcomingEvent } from "@/services/focus/closing";
import type { SyncRunView, SyncStats, SyncTrigger } from "./types";

/** Nomes de arquivo que indicam transcrição ou anotações do Meet/Gemini. */
const TRANSCRIPT_NAME = /transcri|anota[çc]|notas|notes|gemini/i;
/** Eventos que não são compromissos. */
const IGNORED_EVENT_TYPES = ["workingLocation", "birthday"];
/** Uma execução "running" mais antiga que isso é considerada travada. */
const STALE_RUN_MINUTES = 60;

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export const toUserProfile = (user: User): UserProfile => ({
  displayName: user.displayName ?? user.name,
  nicknames: user.nicknames,
  role: user.role,
  team: user.team,
  area: user.area,
  projects: user.projects,
  summaryDetail: user.summaryDetail,
  workStart: user.workStart,
  workEnd: user.workEnd,
});

export const toSyncRunView = (run: SyncRun | null): SyncRunView | null =>
  run && {
    id: run.id,
    status: run.status as SyncRunView["status"],
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    stats: run.stats as SyncStats | null,
    log: run.log,
    error: run.error,
  };

// --- Execução ----------------------------------------------------------------

/** Quando este servidor começou a rodar. */
const PROCESS_START = new Date(Date.now() - process.uptime() * 1000);

/**
 * Encerra execuções que ficaram presas: as que começaram antes deste servidor
 * (ele reiniciou no meio) e as longas demais. As do script rodam em outro processo.
 */
export async function releaseStuckRuns(userId: number) {
  await prisma.syncRun.updateMany({
    where: {
      userId,
      status: "running",
      OR: [
        { startedAt: { lt: new Date(Date.now() - STALE_RUN_MINUTES * 60_000) } },
        { startedAt: { lt: PROCESS_START }, trigger: { not: "script" } },
      ],
    },
    data: { status: "error", error: "Interrompida: o servidor reiniciou no meio.", finishedAt: new Date() },
  });
}

/**
 * Inicia a atualização em segundo plano.
 * Retorna o id da execução, ou null se já houver uma em andamento.
 */
export async function startSync(userId: number, trigger: SyncTrigger) {
  await releaseStuckRuns(userId);

  const running = await prisma.syncRun.findFirst({ where: { userId, status: "running" } });
  if (running) return null;

  const run = await prisma.syncRun.create({ data: { userId, trigger, status: "running" } });
  void runSync(userId, run.id);
  return run.id;
}

/** Executa todas as etapas e registra o resultado na execução. */
export async function runSync(userId: number, runId: number) {
  const lines: string[] = [];
  const log = async (line: string) => {
    lines.push(`[${new Date().toLocaleTimeString("pt-BR")}] ${line}`);
    console.log(`[sync ${runId}] ${line}`);
    await prisma.syncRun.update({ where: { id: runId }, data: { log: lines.join("\n") } });
  };

  try {
    const stats = await syncDay(userId, log);
    await log("Concluído.");
    await prisma.syncRun.update({
      where: { id: runId },
      data: { status: "success", stats: { ...stats }, finishedAt: new Date() },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await log(`Erro: ${message}`);
    await prisma.syncRun.update({
      where: { id: runId },
      data: { status: "error", error: message, finishedAt: new Date() },
    });
  }
}

type Log = (line: string) => Promise<void>;

const isCommitment = (e: CalendarEvent) =>
  e.status !== "cancelled" && e.selfResponse !== "declined" && !IGNORED_EVENT_TYPES.includes(e.eventType ?? "");

/** Compromissos dos próximos dias, só para consulta: não ficam guardados no histórico. */
export async function listUpcoming(userId: number, days: number): Promise<UpcomingEvent[]> {
  const auth = await getGoogleClient(userId);
  const tomorrow = day(getToday()).add(1, "day").startOf("day");
  const events = await listEvents(auth, tomorrow.format(), tomorrow.add(days, "day").format(), env.timeZone);

  return events.filter(isCommitment).map((e) => ({
    title: e.title,
    date: e.allDay ? e.start : toDateKey(e.start),
    time: e.allDay ? null : formatTime(e.start),
    minutes: e.allDay ? 0 : Math.round((Date.parse(e.end) - Date.parse(e.start)) / 60_000),
  }));
}

/** Traz a agenda do último dia útil até hoje (rápido: só o Calendar, sem IA). */
export async function refreshAgenda(userId: number) {
  const auth = await getGoogleClient(userId);
  const today = getToday();
  const from = previousBusinessDay(today);

  const events = (
    await listEvents(
      auth,
      day(from).startOf("day").format(),
      day(today).add(1, "day").startOf("day").format(),
      env.timeZone,
    )
  ).filter(isCommitment);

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

async function syncDay(userId: number, log: Log): Promise<SyncStats> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const profile = toUserProfile(user);
  const { enabled } = await getSettings(userId);
  const today = getToday();
  const from = previousBusinessDay(today);
  const stats: SyncStats = { meetings: 0, transcripts: 0, analyzed: 0, unchanged: 0, failed: 0, suggestion: "unchanged" };

  // 0. Tarefas do Notion (entram na sugestão do dia).
  if (await getNotionConfig(userId)) {
    await log("Sincronizando a Central de Tarefas do Notion...");
    const notion = await syncNotionTasks(userId, { force: true });
    await log(notion.ok ? `${notion.count} tarefas do Notion.` : `Notion: ${notion.error}`);
  }

  // 1. Agenda: do último dia útil até o fim de hoje.
  let agenda: Awaited<ReturnType<typeof refreshAgenda>> | null = null;
  if (enabled.agenda) {
    await log(`Consultando o Google Calendar de ${from} a ${today}...`);
    agenda = await refreshAgenda(userId);
    stats.meetings = agenda.meetings.length;
    await log(`${agenda.meetings.length} eventos na agenda.`);
  } else await log("Google Agenda desconectada.");

  // 2-5. Transcrições e análise das reuniões que já terminaram.
  if (!enabled.drive) await log("Google Drive desconectado: sem transcrições.");
  const finished =
    agenda && enabled.drive ? agenda.meetings.filter(({ meeting }) => !meeting.allDay && meeting.endAt <= new Date()) : [];

  for (const { meeting, event } of finished) {
    try {
      const found = await syncTranscripts(agenda!.auth, meeting, event);
      if (found === 0) continue;
      stats.transcripts += found;
      if (!enabled.ia) continue;

      const analyzed = await analyzeIfChanged(user, profile, meeting, log);
      if (analyzed) stats.analyzed++;
      else stats.unchanged++;
    } catch (error) {
      stats.failed++;
      await log(`Falha em "${meeting.title}": ${error instanceof Error ? error.message : error}`);
    }
  }

  await log(
    `Transcrições: ${stats.transcripts} · analisadas: ${stats.analyzed} · sem mudanças: ${stats.unchanged} · falhas: ${stats.failed}`,
  );

  // 6. Sugestão do dia.
  if (!enabled.ia) {
    await log("IA desconectada: sem análise nem sugestão.");
    return stats;
  }
  try {
    stats.suggestion = await suggestIfChanged(user, profile, today, from, enabled.agenda, log);
  } catch (error) {
    stats.suggestion = "failed";
    await log(`Falha na sugestão do dia: ${error instanceof Error ? error.message : error}`);
  }

  return stats;
}

function saveMeeting(userId: number, event: CalendarEvent, today: string) {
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
  };

  return prisma.meeting.upsert({
    where: { userId_googleEventId: { userId, googleEventId: event.id } },
    create: { userId, googleEventId: event.id, ...data },
    update: data,
  });
}

/**
 * Procura as transcrições nos anexos do evento (onde o Meet/Gemini as coloca)
 * e, se não houver, no Drive pelo título. Só baixa arquivos que mudaram.
 */
async function syncTranscripts(auth: Auth.OAuth2Client, meeting: Meeting, event: CalendarEvent) {
  const files: { file: DriveFile; source: string }[] = [];

  for (const a of event.attachments) {
    if ((!a.mimeType || a.mimeType === GOOGLE_DOC_MIME) && TRANSCRIPT_NAME.test(a.title)) {
      files.push({ file: await getFile(auth, a.fileId), source: "calendar_attachment" });
    }
  }

  if (files.length === 0) {
    const found = await searchDocuments(auth, meeting.title, meeting.startAt.toISOString());
    for (const file of found.filter((f) => TRANSCRIPT_NAME.test(f.name))) {
      files.push({ file, source: "drive_search" });
    }
  }

  for (const { file, source } of files) {
    if (file.mimeType !== GOOGLE_DOC_MIME) continue;

    const key = { meetingId_driveFileId: { meetingId: meeting.id, driveFileId: file.id } };
    const stored = await prisma.transcript.findUnique({ where: key });
    if (stored && stored.modifiedTime === file.modifiedTime) continue;

    const content = await exportDocumentText(auth, file.id);
    const data = {
      title: file.name,
      webLink: file.webViewLink,
      source,
      modifiedTime: file.modifiedTime,
      content,
      contentHash: sha256(content),
    };

    await prisma.transcript.upsert({
      where: key,
      create: { meetingId: meeting.id, driveFileId: file.id, ...data },
      update: data,
    });
  }

  return prisma.transcript.count({ where: { meetingId: meeting.id } });
}

/** Chama a IA só se transcrição, modelo ou perfil mudaram. */
async function analyzeIfChanged(user: User, profile: UserProfile, meeting: Meeting, log: Log) {
  const transcripts = await prisma.transcript.findMany({
    where: { meetingId: meeting.id },
    orderBy: { id: "asc" },
  });

  const model = await getModel(user.id, "reunioes");
  const hash = sha256(
    [model.name, JSON.stringify(profile), ...transcripts.map((t) => t.contentHash)].join("|"),
  );
  if (meeting.analysisHash === hash) return false;

  await log(`Analisando "${meeting.title}" com ${model.name}...`);

  const text = transcripts
    .map((t) => (transcripts.length > 1 ? `### ${t.title}\n${t.content}` : t.content))
    .join("\n\n");

  const result = await analyzeMeeting(
    model,
    profile,
    { title: meeting.title, date: meeting.date, participants: participantNames(meeting.participants) },
    text,
  );

  // A IA só devolve dados validados; a aplicação decide o que salvar.
  const doneTasks = await prisma.task.findMany({
    where: { meetingId: meeting.id, done: true },
    select: { description: true, completedAt: true },
  });
  const done = new Map(doneTasks.map((t) => [t.description, t.completedAt]));

  await prisma.$transaction([
    prisma.meeting.update({
      where: { id: meeting.id },
      data: {
        summary: result.summary,
        topics: result.topics,
        decisions: result.decisions,
        pendingItems: result.pendingItems,
        analysisModel: model.name,
        analysisHash: hash,
        analyzedAt: new Date(),
      },
    }),
    prisma.task.deleteMany({ where: { meetingId: meeting.id } }),
    prisma.task.createMany({
      data: result.myTasks.map((t) => ({
        userId: user.id,
        meetingId: meeting.id,
        description: t.description,
        dueDate: t.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) ? t.dueDate : null,
        // Mantém concluída a tarefa que já tinha sido marcada.
        done: done.has(t.description),
        completedAt: done.get(t.description) ?? null,
      })),
    }),
  ]);

  return true;
}

/** Gera a sugestão do dia quando os dados de entrada mudaram. */
async function suggestIfChanged(
  user: User,
  profile: UserProfile,
  date: string,
  previousDate: string,
  withAgenda: boolean,
  log: Log,
) {
  const weekEnd = day(date).add(7, "day").format("YYYY-MM-DD");
  const [agenda, previous, openTasks, note, notionTasks] = await Promise.all([
    withAgenda ? prisma.meeting.findMany({ where: { userId: user.id, date }, orderBy: { startAt: "asc" } }) : [],
    prisma.meeting.findMany({
      where: { userId: user.id, date: { gte: previousDate, lte: date }, summary: { not: null } },
      orderBy: { startAt: "asc" },
    }),
    prisma.task.findMany({
      where: { userId: user.id, done: false, createdAt: { gte: day(date).subtract(14, "day").toDate() } },
      include: { meeting: { select: { title: true } } },
    }),
    prisma.dailyNote.findUnique({ where: { userId_date: { userId: user.id, date } } }),
    // Notion: em aberto com data até a próxima semana (inclui atrasadas).
    prisma.notionTask.findMany({
      where: {
        userId: user.id,
        statusGroup: { not: "done" },
        OR: [{ scheduledDate: { lte: weekEnd } }, { dueDate: { lte: weekEnd } }],
      },
      orderBy: [{ dueDate: "asc" }, { scheduledDate: "asc" }],
      take: 30,
    }),
  ]);

  const input = {
    date,
    weekday: formatDayLong(date),
    agenda: agenda.map((m) => ({
      time: m.allDay ? "Dia todo" : `${formatTime(m.startAt)}–${formatTime(m.endAt)}`,
      title: m.title,
    })),
    conflicts: findConflicts(agenda).map((c) => c.label),
    previousMeetings: previous.map((m) => ({
      title: m.title,
      summary: m.summary!,
      decisions: (m.decisions as string[]) ?? [],
      pendingItems: (m.pendingItems as string[]) ?? [],
    })),
    openTasks: [
      ...openTasks.map((t) => ({ description: t.description, dueDate: t.dueDate, meeting: t.meeting?.title ?? null })),
      ...notionTasks.map((t) => ({
        description: [t.title, t.area && `(${t.area})`, t.scheduledDate && `planejada para ${t.scheduledDate}`]
          .filter(Boolean)
          .join(" "),
        dueDate: t.dueDate,
        meeting: null,
      })),
    ],
    notes: note?.content ?? null,
  };

  const model = await getModel(user.id, "reunioes");
  const inputHash = sha256(model.name + JSON.stringify(profile) + JSON.stringify(input));
  const key = { userId_date: { userId: user.id, date } };
  const current = await prisma.dailySuggestion.findUnique({ where: key });

  if (current?.inputHash === inputHash) {
    await log("Sugestão do dia sem mudanças nos dados.");
    return "unchanged";
  }

  await log("Gerando a sugestão do dia...");
  const content = await suggestDay(model, profile, input);
  const data = { content, model: model.name, inputHash, createdAt: new Date() };

  await prisma.dailySuggestion.upsert({
    where: key,
    create: { userId: user.id, date, ...data },
    update: data,
  });

  return "generated";
}

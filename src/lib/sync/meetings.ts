import "server-only";
import { createHash } from "node:crypto";
import type { Auth } from "googleapis";
import type { Meeting, User } from "@/generated/prisma/client";
import { participantNames } from "@/utils/agenda";
import { prisma } from "@/lib/prisma";
import { getModel } from "@/lib/ai/model";
import { analyzeMeeting } from "@/lib/ai/prompts";
import { toUserProfile } from "@/lib/ai/user-profile";
import { exportDocumentText, getFile, GOOGLE_DOC_MIME, searchDocuments } from "@/services/google/drive";
import type { CalendarEvent, DriveFile } from "@/@types/google";
import type { Log } from "@/@types/sync";

/** Nomes de arquivo que indicam transcrição ou anotações do Meet/Gemini. */
const TRANSCRIPT_NAME = /transcri|anota[çc]|notas|notes|gemini/i;
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/**
 * Procura as transcrições nos anexos do evento (onde o Meet/Gemini as coloca)
 * e, se não houver, no Drive pelo título. Só baixa arquivos que mudaram.
 */
export async function syncTranscripts(auth: Auth.OAuth2Client, meeting: Meeting, event: CalendarEvent) {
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

/**
 * Chama a IA só se transcrição, modelo ou perfil mudaram. Com `force`, refaz mesmo
 * sem mudanças (botão "Refazer resumo").
 */
export async function analyzeIfChanged(user: User, meeting: Meeting, log: Log, { force = false } = {}) {
  const profile = toUserProfile(user);
  const transcripts = await prisma.transcript.findMany({
    where: { meetingId: meeting.id },
    orderBy: { id: "asc" },
  });

  const model = await getModel(user.id, "reunioes");
  if (!model) {
    await log(`Nenhum modelo pode ler "${meeting.title}" agora.`);
    return false;
  }
  const hash = sha256(
    [model.name, JSON.stringify(profile), ...transcripts.map((t) => t.contentHash)].join("|"),
  );
  if (!force && meeting.analysisHash === hash) return false;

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

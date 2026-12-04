import type { SyncRun } from "@/generated/prisma/client";
import { previousBusinessDay, today as getToday } from "@/utils/date";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/integrations/settings";
import { getNotionConfig } from "@/lib/notion/config";
import { syncNotionTasks } from "@/lib/notion/sync";
import { refreshAgenda } from "./agenda";
import { analyzeIfChanged, syncTranscripts } from "./meetings";
import { isMeeting } from "@/lib/meetings";
import type { Log, SyncRunView, SyncStats, SyncTrigger } from "@/@types/sync";

/** Uma execução "running" mais antiga que isso é considerada travada. */
const STALE_RUN_MINUTES = 60;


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

async function syncDay(userId: number, log: Log): Promise<SyncStats> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const { enabled } = await getSettings(userId);
  const today = getToday();
  const from = previousBusinessDay(today);
  const stats: SyncStats = { meetings: 0, transcripts: 0, analyzed: 0, unchanged: 0, failed: 0 };

  if (await getNotionConfig(userId)) {
    await log("Sincronizando as tarefas do Notion...");
    const notion = await syncNotionTasks(userId, { force: true });
    await log(notion.ok ? `${notion.count} tarefas do Notion.` : `Notion: ${notion.error}`);
  }

  // Agenda: do último dia útil até o fim de hoje.
  let agenda: Awaited<ReturnType<typeof refreshAgenda>> | null = null;
  if (enabled.agenda) {
    await log(`Consultando o Google Calendar de ${from} a ${today}...`);
    agenda = await refreshAgenda(userId);
    stats.meetings = agenda.meetings.length;
    await log(`${agenda.meetings.length} eventos na agenda.`);
  } else await log("Google Agenda desconectada.");

  // Transcrições e análise das reuniões que já terminaram.
  if (!enabled.drive) await log("Google Drive desconectado: sem transcrições.");
  if (!enabled.ia) await log("IA desligada: sem análise das reuniões.");
  const finished =
    agenda && enabled.drive ? agenda.meetings.filter(({ meeting }) => isMeeting(meeting) && !meeting.allDay && meeting.endAt <= new Date()) : [];

  for (const { meeting, event } of finished) {
    try {
      const found = await syncTranscripts(agenda!.auth, meeting, event);
      if (found === 0) continue;
      stats.transcripts += found;
      if (!enabled.ia) continue;

      const analyzed = await analyzeIfChanged(user, meeting, log);
      if (analyzed) stats.analyzed++;
      else stats.unchanged++;
    } catch (error) {
      stats.failed++;
      await log(`Falha em "${meeting.title}": ${error instanceof Error ? error.message : error}`);
    }
  }

  await log(
    `Transcrições: ${stats.transcripts}; analisadas: ${stats.analyzed}; sem mudanças: ${stats.unchanged}; falhas: ${stats.failed}.`,
  );

  return stats;
}

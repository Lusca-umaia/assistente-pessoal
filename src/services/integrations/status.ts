import { google } from "googleapis";
import type { User } from "@/generated/prisma/client";
import { today } from "@/lib/date";
import { env } from "@/lib/env";
import { forget, getJson, memo, withTimeout } from "@/lib/memo";
import { prisma } from "@/lib/prisma";
import { unreadLabel } from "@/lib/unread";
import { checkGemini } from "@/services/ai/gemini";
import { getGeminiKey } from "@/services/ai/model";
import { isOllamaUp } from "@/services/ai/ollama";
import { explainGoogleError, getGoogleClient, type GoogleService, hasScope } from "@/services/google/auth";
import { getInbox, inboxKey } from "@/services/google/gmail";
import { getNews } from "@/services/news/news";
import { getNotionConfig } from "@/services/notion/client";
import { agendaKey } from "@/services/sync/agenda";
import { voiceName } from "@/services/voice/catalog";
import { resolveVoice } from "@/services/voice/voices";
import { getQuotes } from "@/services/world/markets";
import { getWeather } from "@/services/world/weather";
import { type AiSettings, getSettings, type IntegrationKey, type IntegrationSettings } from "./settings";

/**
 * - connected: ligada e respondendo
 * - disconnected: desligada, ou ainda não autorizada
 * - error: ligada, mas com problema
 * - missing: precisa ser instalada neste computador
 */
type IntegrationState = "connected" | "disconnected" | "error" | "missing";

export interface IntegrationView {
  key: IntegrationKey;
  state: IntegrationState;
  /** O que está vindo dela agora. */
  detail: string | null;
  /** O que deu errado e como resolver. */
  error: string | null;
}

type Check = Omit<IntegrationView, "key">;

const CHECK_MS = 5000;
const CHECK_TTL_MS = 60_000;

const connected = (detail: string | null = null): Check => ({ state: "connected", detail, error: null });
const failed = (error: string): Check => ({ state: "error", detail: null, error });
const OFF: Check = { state: "disconnected", detail: null, error: null };

const checkKey = (userId: number, service: GoogleService) => `check:${service}:${userId}`;

/** Esquece o que estava guardado, para a tela e a central verem a mudança na hora. */
export function forgetChecks(userId: number) {
  for (const service of ["agenda", "drive", "gmail"] as const) forget(checkKey(userId, service));
  forget(inboxKey(userId));
  forget(agendaKey(userId));
  forget(geminiCheckKey(userId));
}

/** Uma chamada leve, só para saber se o serviço responde. */
async function callGoogle(userId: number, service: GoogleService): Promise<Check> {
  try {
    if (service === "gmail") {
      const { inbox, error } = await getInbox(userId);
      if (!inbox) return failed(error ?? "O Gmail não respondeu. Tente de novo em instantes.");
      return connected(`${unreadLabel(inbox.unread)} não lido${inbox.unread === 1 ? "" : "s"}`);
    }
    const auth = await getGoogleClient(userId);
    if (service === "agenda") {
      await google.calendar({ version: "v3", auth }).calendars.get({ calendarId: "primary" });
      const events = await prisma.meeting.count({ where: { userId, date: today() } });
      return connected(events === 0 ? "Nenhum compromisso hoje" : events === 1 ? "1 compromisso hoje" : `${events} compromissos hoje`);
    }
    await google.drive({ version: "v3", auth }).about.get({ fields: "user(emailAddress)" });
    const transcripts = await prisma.transcript.count({ where: { meeting: { userId } } });
    return connected(transcripts === 0 ? "Nenhuma transcrição encontrada ainda" : transcripts === 1 ? "1 transcrição lida" : `${transcripts} transcrições lidas`);
  } catch (error) {
    return failed(explainGoogleError(error, service));
  }
}

async function checkGoogle(user: User, service: GoogleService): Promise<Check> {
  if (!user.googleRefreshToken || !hasScope(user.googleScopes, service)) return OFF;
  const check = await withTimeout(
    memo(checkKey(user.id, service), CHECK_TTL_MS, () => callGoogle(user.id, service)),
    CHECK_MS,
    null,
  );
  return check ?? connected("Sem resposta agora");
}

async function checkNotion(userId: number): Promise<Check> {
  const config = await getNotionConfig(userId);
  if (!config) return OFF;
  const [saved, count] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { notionDatabaseTitle: true, notionSyncError: true } }),
    prisma.taskItem.count({ where: { userId, notionPageId: { not: null } } }),
  ]);
  if (saved.notionSyncError) return failed(saved.notionSyncError);
  const tasks = count === 1 ? "1 tarefa" : `${count} tarefas`;
  return connected(saved.notionDatabaseTitle ? `${saved.notionDatabaseTitle}, ${tasks}` : tasks);
}

export const geminiCheckKey = (userId: number) => `check:gemini:${userId}`;

/** A chave e o modelo continuam valendo? */
async function checkGeminiStatus(userId: number, { geminiModel, allowPrivate }: AiSettings): Promise<Check> {
  const saved = await getGeminiKey(userId);
  if (!saved || !geminiModel) return failed("Falta a chave do Gemini. Cole de novo em Ajustar.");
  const check = memo(geminiCheckKey(userId), CHECK_TTL_MS, async () => {
    try {
      const label = await checkGemini(saved.key, geminiModel);
      return connected(`${label}${allowPrivate ? "" : ", e-mails e reuniões neste computador"}`);
    } catch (error) {
      return failed(error instanceof Error ? error.message : "O Gemini não respondeu.");
    }
  });
  return (await withTimeout(check, CHECK_MS, null)) ?? connected("Sem resposta agora");
}

async function checkAi(): Promise<Check> {
  if (env.ai.provider !== "ollama") return connected(`${env.ai.model} em ${new URL(env.ai.baseUrl).host}`);
  if (!(await isOllamaUp())) {
    return env.ai.autoStart
      ? connected(`${env.ai.model}, em repouso até ser usada`)
      : failed("O Ollama está desligado. Abra o Ollama ou conecte de novo.");
  }
  try {
    const { models } = await getJson<{ models: { name: string }[] }>(new URL("/api/tags", env.ai.baseUrl).href, 3000);
    const installed = models.some((m) => m.name === env.ai.model || m.name === `${env.ai.model}:latest`);
    return installed ? connected(env.ai.model) : failed(`O modelo ${env.ai.model} não está instalado. Rode: ollama pull ${env.ai.model}`);
  } catch {
    return failed("O Ollama não respondeu. Tente de novo em instantes.");
  }
}

function checkVoice(chosen: string | null): Check {
  const voice = resolveVoice(chosen);
  if (voice) return connected(`Voz ${voiceName(voice)}`);
  return { state: "missing", detail: null, error: "Baixe uma voz para o Jarvis falar com ela." };
}

async function checkWorld(key: "clima" | "cotacoes" | "noticias" | "busca", settings: IntegrationSettings): Promise<Check> {
  const noAnswer = failed("A fonte não respondeu agora. O Jarvis tenta de novo sozinho.");
  switch (key) {
    case "clima": {
      const weather = await withTimeout(getWeather(settings.city), CHECK_MS, null);
      return weather ? connected(`${weather.city}, ${weather.temperature} graus`) : noAnswer;
    }
    case "cotacoes": {
      const quotes = await withTimeout(getQuotes(), CHECK_MS, null);
      const usd = quotes?.find((q) => q.code === "USD");
      return usd ? connected(`Dólar a ${usd.value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`) : noAnswer;
    }
    case "noticias": {
      const news = await withTimeout(getNews(), CHECK_MS, []);
      return news.length ? connected(`${news.length} manchetes em ${new Set(news.map((n) => n.topic)).size} temas`) : noAnswer;
    }
    case "busca":
      return connected("Google Notícias e Wikipédia");
  }
}

function check(user: User, key: IntegrationKey, settings: IntegrationSettings): Promise<Check> | Check {
  // A voz não instalada aparece como tal mesmo desligada: ligar não adiantaria.
  if (key === "voz" && !resolveVoice(null)) return checkVoice(null);
  if (!settings.enabled[key]) return OFF;
  switch (key) {
    case "agenda":
    case "drive":
    case "gmail":
      return checkGoogle(user, key);
    case "notion":
      return checkNotion(user.id);
    case "ia":
      return settings.ai.provider === "gemini" ? checkGeminiStatus(user.id, settings.ai) : checkAi();
    case "voz":
      return checkVoice(settings.voice);
    default:
      return checkWorld(key, settings);
  }
}

/** Situação de todas as integrações, conferida agora. */
export async function listIntegrations(user: User, keys: readonly IntegrationKey[]) {
  const settings = await getSettings(user.id);
  const views = await Promise.all(keys.map(async (key): Promise<IntegrationView> => ({ key, ...(await check(user, key, settings)) })));
  return { views, city: settings.city ?? env.world.city, ai: settings.ai };
}

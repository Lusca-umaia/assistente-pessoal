import { google } from "googleapis";
import type { User } from "@/generated/prisma/client";
import { today } from "@/lib/date";
import { env } from "@/lib/env";
import { forget, getJson, memo, withTimeout } from "@/lib/memo";
import { prisma } from "@/lib/prisma";
import { isOllamaUp } from "@/services/ai/ollama";
import { explainGoogleError, getGoogleClient, type GoogleService, hasScope } from "@/services/google/auth";
import { getNews } from "@/services/news/news";
import { voiceName } from "@/services/voice/catalog";
import { resolveVoice } from "@/services/voice/piper";
import { getQuotes } from "@/services/world/markets";
import { getWeather } from "@/services/world/weather";
import { getSettings, type IntegrationKey, type IntegrationSettings } from "./settings";

/**
 * - connected: ligada e respondendo
 * - disconnected: desligada, ou ainda não autorizada
 * - error: ligada, mas com problema
 * - missing: precisa ser instalada neste computador
 */
export type IntegrationState = "connected" | "disconnected" | "error" | "missing";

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
  for (const service of ["agenda", "drive"] as const) forget(checkKey(userId, service));
  forget(`agenda:${userId}`);
}

/** Uma chamada leve, só para saber se o serviço responde. */
async function callGoogle(userId: number, service: GoogleService): Promise<Check> {
  try {
    const auth = await getGoogleClient(userId);
    if (service === "agenda") {
      await google.calendar({ version: "v3", auth }).calendars.get({ calendarId: "primary" });
      const events = await prisma.meeting.count({ where: { userId, date: today() } });
      return connected(events === 1 ? "1 compromisso hoje" : `${events} compromissos hoje`);
    }
    await google.drive({ version: "v3", auth }).about.get({ fields: "user(emailAddress)" });
    const transcripts = await prisma.transcript.count({ where: { meeting: { userId } } });
    return connected(transcripts === 1 ? "1 transcrição lida" : `${transcripts} transcrições lidas`);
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

async function checkAi(): Promise<Check> {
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
      return checkGoogle(user, key);
    case "ia":
      return checkAi();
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
  return { views, city: settings.city ?? env.world.city };
}

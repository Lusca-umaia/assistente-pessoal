import "server-only";
/** Variáveis de ambiente (.env.local / .env) em um só lugar. */

import { parseNotionId } from "@/utils/notion-id";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} não configurado no .env.local.`);
  return value;
}

export const env = {
  get googleClientId() {
    return required("GOOGLE_CLIENT_ID");
  },
  get googleClientSecret() {
    return required("GOOGLE_CLIENT_SECRET");
  },
  appUrl: process.env.APP_URL ?? "http://localhost:3000",
  timeZone: process.env.TIME_ZONE ?? "America/Sao_Paulo",
  databaseUrl: process.env.DATABASE_URL ?? "file:./.data/assistente.db",

  ai: {
    provider: process.env.AI_PROVIDER ?? "ollama", // "ollama" | "openai-compatible"
    baseUrl: process.env.AI_BASE_URL ?? "http://127.0.0.1:11434",
    model: process.env.AI_MODEL ?? "qwen3.5:4b",
    /** Um modelo de 4B com 8192 cabe inteiro em 6 GB de vídeo; mais que isso, parte vai para a CPU. */
    contextSize: Number(process.env.AI_CONTEXT_SIZE ?? 8192),
    maxChunkChars: Number(process.env.AI_MAX_CHUNK_CHARS ?? 12000),
    timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 10 * 60 * 1000),
    /** Liga o Ollama deste computador quando ele estiver desligado. */
    autoStart: process.env.OLLAMA_AUTOSTART !== "0",
  },

  gemini: {
    key: process.env.GEMINI_API_KEY || null,
    baseUrl: process.env.GEMINI_BASE_URL ?? "https://generativelanguage.googleapis.com",
  },

  notion: {
    token: process.env.NOTION_TOKEN || null,
    databaseId: parseNotionId(process.env.NOTION_DATABASE_ID),
    /** Intervalo mínimo entre sincronizações automáticas. */
    syncMinutes: Number(process.env.NOTION_SYNC_MINUTES ?? 5),
    /** Nomes das propriedades (opcional: por padrão são detectadas pelo tipo e nome). */
    props: {
      title: process.env.NOTION_PROP_TITLE || null,
      status: process.env.NOTION_PROP_STATUS || null,
      scheduled: process.env.NOTION_PROP_SCHEDULED || null,
      due: process.env.NOTION_PROP_DUE || null,
      area: process.env.NOTION_PROP_AREA || null,
      priority: process.env.NOTION_PROP_PRIORITY || null,
      effort: process.env.NOTION_PROP_EFFORT || null,
      recurrence: process.env.NOTION_PROP_RECURRENCE || null,
    },
  },

  /** Voz local do Jarvis (Piper TTS). Instale com: npm run voice:install */
  voice: {
    dir: process.env.PIPER_DIR || ".voice",
    model: process.env.PIPER_VOICE || "pt_BR-faber-medium",
    /** < 1 fala mais rápido; > 1, mais devagar. */
    lengthScale: Number(process.env.PIPER_LENGTH_SCALE ?? 0.95),
  },

  world: {
    city: process.env.WEATHER_CITY || "São Paulo",
    latitude: process.env.WEATHER_LAT ? Number(process.env.WEATHER_LAT) : null,
    longitude: process.env.WEATHER_LON ? Number(process.env.WEATHER_LON) : null,
  },
};

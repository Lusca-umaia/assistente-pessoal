/** Variáveis de ambiente (.env.local / .env) em um só lugar. */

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
    baseUrl: process.env.AI_BASE_URL ?? "http://127.0.0.1:11434",
    model: process.env.AI_MODEL ?? "qwen3.5:9b",
    /** Tamanho do contexto: 8192 tokens cabe na memória de vídeo junto com um modelo de 9B. */
    contextSize: Number(process.env.AI_CONTEXT_SIZE ?? 8192),
    maxChunkChars: Number(process.env.AI_MAX_CHUNK_CHARS ?? 12000),
    timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 10 * 60 * 1000),
    /** Liga o Ollama deste computador quando ele estiver desligado. */
    autoStart: process.env.OLLAMA_AUTOSTART !== "0",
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

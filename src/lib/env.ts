/** Variáveis de ambiente (.env.local) em um só lugar. */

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
    contextSize: Number(process.env.AI_CONTEXT_SIZE ?? 16384),
    maxChunkChars: Number(process.env.AI_MAX_CHUNK_CHARS ?? 30000),
    timeoutMs: Number(process.env.AI_TIMEOUT_MS ?? 10 * 60 * 1000),
  },
};

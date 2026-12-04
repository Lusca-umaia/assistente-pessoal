import { z } from "zod";

const LIMIT = "Use um número de 1 a 100.";

/**
 * O Gemini em Ajustes > Inteligência. A chave em branco mantém a já salva
 * (o servidor confere se existe uma).
 */
export const geminiSettingsSchema = z.object({
  key: z
    .string()
    .trim()
    .refine((k) => k === "" || /^[\w.-]{20,200}$/.test(k), "Isso não parece uma chave do Gemini. Copie de novo do Google AI Studio."),
  model: z.string().regex(/^gemini-[\w.-]{1,60}$/, "Escolha um modelo da lista."),
  allowPrivate: z.boolean(),
  fallback: z.boolean(),
  planner: z.enum(["gemini", "local"]),
  planLimit: z.string().transform(Number).pipe(z.number({ error: LIMIT }).int(LIMIT).min(1, LIMIT).max(100, LIMIT)),
});

export type GeminiSettingsValues = z.input<typeof geminiSettingsSchema>;
export type GeminiSettingsData = z.output<typeof geminiSettingsSchema>;

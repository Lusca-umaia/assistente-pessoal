import { z } from "zod";

const optional = z.string().trim().max(500).transform((v) => v || null);
const time = z.string().regex(/^\d{2}:\d{2}$/, "Use o formato HH:MM");

/** Regras do formulário de pré-cadastro (validadas no servidor). */
export const profileSchema = z
  .object({
    displayName: z.string().trim().min(2, "Informe como prefere ser chamado").max(100),
    nicknames: optional,
    role: z.string().trim().min(2, "Informe seu cargo").max(100),
    team: optional,
    area: optional,
    projects: z.string().trim().max(3000).transform((v) => v || null),
    summaryDetail: z.enum(["curto", "detalhado"]),
    workStart: time,
    workEnd: time,
  })
  .refine((p) => p.workStart < p.workEnd, {
    path: ["workEnd"],
    message: "O fim precisa ser depois do início",
  });

/** Valores do formulário (tudo string, como nos inputs). */
export interface ProfileValues {
  displayName: string;
  nicknames: string;
  role: string;
  team: string;
  area: string;
  projects: string;
  summaryDetail: "curto" | "detalhado";
  workStart: string;
  workEnd: string;
}

export type ProfileErrors = Partial<Record<keyof ProfileValues, string>>;

export type SaveProfileResult = { ok: true } | { ok: false; errors: ProfileErrors };

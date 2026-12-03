import { z } from "zod";

/** O melhor período para foco. */
export const FOCUS_TIMES = ["livre", "manha", "tarde", "noite"] as const;
export type FocusTime = (typeof FOCUS_TIMES)[number];

/** O jeito de falar que a pessoa prefere. */
export const TONES = ["padrao", "direto", "acolhedor", "espirituoso"] as const;
export type Tone = (typeof TONES)[number];

/** Dias de descanso; 0 é domingo. */
export const restDaysSchema = z.array(z.number().int().min(0).max(6)).max(6, "Deixe ao menos um dia para as tarefas");

const optional = z.string().trim().max(500).transform((v) => v || null);
const time = z.string().regex(/^\d{2}:\d{2}$/, "Use o formato HH:MM");
const longText = z.string().trim().max(600, "Use até 600 caracteres").transform((v) => v || null);
/** Número que chega como texto do campo. */
const whole = (min: number, max: number) => z.string().transform(Number).pipe(z.number().int().min(min).max(max));

/** O perfil: o formulário valida com ele no navegador, e o servidor de novo ao gravar. */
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
    focusTime: z.enum(FOCUS_TIMES),
    focusMinutes: whole(15, 180),
    maxHours: whole(1, 16),
    restDays: restDaysSchema,
    tone: z.enum(TONES),
    aboutGoals: longText,
    aboutMe: longText,
    aboutAvoid: longText,
    aboutShared: z.boolean(),
  })
  .refine((p) => p.workStart < p.workEnd, {
    path: ["workEnd"],
    message: "O fim precisa ser depois do início",
  });

/** O perfil como fica nos campos. */
export type ProfileValues = z.input<typeof profileSchema>;
/** O perfil validado, como vai para o banco. */
export type ProfileData = z.output<typeof profileSchema>;
export type ProfileErrors = Partial<Record<keyof ProfileValues, string>>;

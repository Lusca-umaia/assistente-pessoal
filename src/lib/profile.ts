import { z } from "zod";
import type { User } from "@/generated/prisma/client";
import { FOCUS_TIMES, type FocusTime, restDaysSchema, toRhythm } from "./rhythm";

const optional = z.string().trim().max(500).transform((v) => v || null);
const time = z.string().regex(/^\d{2}:\d{2}$/, "Use o formato HH:MM");

const longText = z.string().trim().max(600, "Use até 600 caracteres").transform((v) => v || null);

/** O jeito de falar que a pessoa prefere. */
const TONES = ["padrao", "direto", "acolhedor", "espirituoso"] as const;
export type Tone = (typeof TONES)[number];

/** Regras do perfil, conferidas no servidor. */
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
    focusMinutes: z.coerce.number().int().min(15).max(180),
    maxHours: z.coerce.number().int().min(1).max(16),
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
  focusTime: FocusTime;
  focusMinutes: string;
  maxHours: string;
  restDays: number[];
  tone: Tone;
  aboutGoals: string;
  aboutMe: string;
  aboutAvoid: string;
  aboutShared: boolean;
}

export type ProfileErrors = Partial<Record<keyof ProfileValues, string>>;

export const toProfileValues = (user: User): ProfileValues => ({
  displayName: user.displayName ?? user.name?.split(" ")[0] ?? "",
  nicknames: user.nicknames ?? "",
  role: user.role ?? "",
  team: user.team ?? "",
  area: user.area ?? "",
  projects: user.projects ?? "",
  summaryDetail: user.summaryDetail === "detalhado" ? "detalhado" : "curto",
  workStart: user.workStart,
  workEnd: user.workEnd,
  focusTime: toRhythm(user).focusTime,
  focusMinutes: String(user.focusMinutes),
  maxHours: String(user.maxHours),
  restDays: toRhythm(user).restDays,
  tone: TONES.find((t) => t === user.tone) ?? "padrao",
  aboutGoals: user.aboutGoals ?? "",
  aboutMe: user.aboutMe ?? "",
  aboutAvoid: user.aboutAvoid ?? "",
  aboutShared: user.aboutShared,
});

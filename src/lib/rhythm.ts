import { z } from "zod";
import type { User } from "@/generated/prisma/client";

export const FOCUS_TIMES = ["livre", "manha", "tarde", "noite"] as const;
export type FocusTime = (typeof FOCUS_TIMES)[number];

/** O ritmo da pessoa, como as regras usam. */
export interface Rhythm {
  focusTime: FocusTime;
  /** Duração de uma sessão de foco, em minutos. */
  session: number;
  /** Tarefas e compromissos que cabem num dia, em minutos. */
  capacity: number;
  /** Dias de descanso; 0 é domingo. */
  restDays: number[];
}

export const FOCUS_TIME_LABELS: Record<FocusTime, string> = {
  livre: "Tanto faz",
  manha: "De manhã",
  tarde: "À tarde",
  noite: "À noite",
};

/** O melhor período para foco, em minutos desde a meia-noite. */
export const PEAK: Record<FocusTime, [start: number, end: number] | null> = {
  livre: null,
  manha: [5 * 60, 12 * 60],
  tarde: [12 * 60, 18 * 60],
  noite: [18 * 60, 24 * 60],
};

export const restDaysSchema = z.array(z.number().int().min(0).max(6)).max(6, "Deixe ao menos um dia para as tarefas");

export function toRhythm(user: User): Rhythm {
  const rest = restDaysSchema.safeParse(user.restDays);
  return {
    focusTime: FOCUS_TIMES.find((t) => t === user.focusTime) ?? "livre",
    session: user.focusMinutes,
    capacity: user.maxHours * 60,
    restDays: rest.success ? rest.data : [0, 6],
  };
}

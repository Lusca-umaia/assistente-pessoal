import type { User } from "@/generated/prisma/client";
import { type ProfileValues, TONES } from "@/utils/validations/profile-schema";
import { toRhythm } from "./rhythm";

export type { ProfileValues, Tone } from "@/utils/validations/profile-schema";

/** O perfil do banco como fica nos campos do formulário. */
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

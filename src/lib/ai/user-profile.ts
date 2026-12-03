import type { User } from "@/generated/prisma/client";
import type { UserProfile } from "@/@types/ai";

export const toUserProfile = (user: User): UserProfile => ({
  displayName: user.displayName ?? user.name,
  nicknames: user.nicknames,
  role: user.role,
  team: user.team,
  area: user.area,
  projects: user.projects,
  summaryDetail: user.summaryDetail,
  workStart: user.workStart,
  workEnd: user.workEnd,
});

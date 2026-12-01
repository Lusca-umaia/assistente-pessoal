"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { profileSchema, type ProfileErrors, type ProfileValues, type SaveProfileResult } from "@/features/settings/profile/types";

/** Valida e salva o perfil; no primeiro envio marca o cadastro como concluído. */
export async function saveProfile(values: ProfileValues): Promise<SaveProfileResult> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse(values);

  if (!parsed.success) {
    const errors: ProfileErrors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as keyof ProfileValues;
      errors[field] ??= issue.message;
    }
    return { ok: false, errors };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { ...parsed.data, onboardedAt: user.onboardedAt ?? new Date() },
  });

  revalidatePath("/", "layout");
  return { ok: true };
}

"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { type ProfileErrors, profileSchema, type ProfileValues } from "@/utils/validations/profile-schema";
import { requireUser } from "@/lib/session";

/** Valida e salva o perfil; no primeiro envio, conclui o cadastro. */
export async function saveProfileAction(values: ProfileValues): Promise<{ ok: true } | { ok: false; errors: ProfileErrors }> {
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

"use server";

import { revalidatePath } from "next/cache";
import { forget } from "@/lib/memo";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { inboxKey } from "@/services/google/gmail";

/** Desliga o Gmail no Jarvis. A permissão no Google só o próprio usuário revoga. */
export async function disconnectGmailAction() {
  const user = await requireUser();
  await prisma.user.update({ where: { id: user.id }, data: { gmailEnabled: false } });
  forget(inboxKey(user.id));
  revalidatePath("/", "layout");
}

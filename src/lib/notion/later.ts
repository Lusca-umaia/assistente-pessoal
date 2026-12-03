import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { pushPending, trashPages } from "./sync";

/**
 * Leva as mudanças para o Notion depois de responder, para a tela não esperar
 * por ele. Sem o Notion conectado, não faz nada. O que falhar vai de novo na
 * próxima sincronização, e o erro aparece no topo de Hoje.
 */
export function mirrorLater(userId: number, trash: string[] = []) {
  after(async () => {
    if (trash.length > 0) await trashPages(userId, trash);
    const result = await pushPending(userId);
    if (result.error) await prisma.user.update({ where: { id: userId }, data: { notionSyncError: result.error } }).catch(() => null);
  });
}

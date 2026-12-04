"use server";

import { revalidatePath } from "next/cache";
import { parseNotionId } from "@/utils/notion-id";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { setEnabled } from "@/lib/integrations/settings";
import { notionFetch } from "@/services/notion/client";
import { syncNotionTasks } from "@/lib/notion/sync";
import { describeNotionDatabase, listNotionDatabases } from "@/lib/notion/databases";
import { forgetNotionOptions } from "@/lib/tasks/options";
import { notionConnectSchema } from "@/utils/validations/notion-schema";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const fail = (error: unknown): { ok: false; error: string } => ({
  ok: false,
  error: error instanceof Error ? error.message : String(error),
});

/** Token digitado ou, se vazio, o já salvo (para trocar só a base). */
async function resolveToken(userId: number, typed: string) {
  const token = typed.trim();
  if (token) return token;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { notionToken: true } });
  if (!user.notionToken) throw new Error("Cole o token da integração do Notion.");
  return user.notionToken;
}

/** Sincroniza a base do Notion agora (ou só se estiver desatualizada). */
export async function syncNotionAction(force = true) {
  const user = await requireUser();
  const result = await syncNotionTasks(user.id, { force });
  if (!result.skipped) revalidatePath("/", "layout");
  return result;
}

/** Lista as bases que a integração enxerga, para escolher na tela. */
export async function listNotionDatabasesAction(typedToken: string): Promise<Result<{ id: string; title: string; url: string }[]>> {
  const user = await requireUser();
  try {
    const token = await resolveToken(user.id, typedToken);
    const databases = await listNotionDatabases(token);
    if (databases.length === 0) {
      return {
        ok: false,
        error: "A integração ainda não enxerga nenhuma base. No Notion, abra a base → ••• → Conexões e adicione a integração.",
      };
    }
    return { ok: true, data: databases };
  } catch (error) {
    return fail(error);
  }
}

/** Valida token + base, salva a conexão e faz a primeira sincronização. */
export async function connectNotionAction(input: { token: string; database: string }): Promise<Result<{ title: string; count: number }>> {
  const user = await requireUser();
  const parsed = notionConnectSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira os campos." };
  try {
    const token = await resolveToken(user.id, parsed.data.token);
    const databaseId = parseNotionId(parsed.data.database);
    if (!databaseId) return { ok: false, error: "Escolha uma base ou cole o link dela." };

    await notionFetch(token, "/users/me"); // token válido?
    const info = await describeNotionDatabase(token, databaseId);
    if (!info.mapping.status) {
      return { ok: false, error: `A base "${info.title}" não tem uma propriedade de Status ou caixa de seleção para marcar as tarefas.` };
    }

    const { notionDatabaseId: previous } = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { notionDatabaseId: true } });
    if (previous) forgetNotionOptions(user.id, previous);
    await prisma.$transaction([
      // Trocou de base: as tarefas continuam aqui e ganham páginas na base nova.
      ...(previous && previous !== databaseId
        ? [prisma.taskItem.updateMany({ where: { userId: user.id }, data: { notionPageId: null, url: null, notionEditedAt: null, syncedAt: null, notionDirty: false } })]
        : []),
      prisma.user.update({
        where: { id: user.id },
        data: {
          notionToken: token,
          notionDatabaseId: databaseId,
          notionDatabaseTitle: info.title,
          notionSyncedAt: null,
          notionSyncError: null,
        },
      }),
    ]);

    await setEnabled(user.id, "notion", true);
    const sync = await syncNotionTasks(user.id, { force: true });
    revalidatePath("/", "layout");
    if (!sync.ok) return { ok: false, error: sync.error ?? "Falha na primeira sincronização." };
    return { ok: true, data: { title: info.title, count: sync.count ?? 0 } };
  } catch (error) {
    return fail(error);
  }
}

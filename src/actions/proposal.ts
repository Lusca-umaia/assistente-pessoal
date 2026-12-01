"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { applyProposal, type ApplyResult, undoChanges } from "@/services/tasks/apply";
import { type ProposalInput, proposalSchema } from "@/services/tasks/proposal";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const fail = (error: unknown): { ok: false; error: string } => ({
  ok: false,
  error: error instanceof Error ? error.message : "Não foi possível gravar no Notion.",
});

/** Grava o que a pessoa confirmou na proposta. */
export async function applyProposalAction(input: ProposalInput): Promise<Result<ApplyResult>> {
  const user = await requireUser();
  const parsed = proposalSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "A proposta tem algum campo inválido. Confira e tente de novo." };
  try {
    const data = await applyProposal(user.id, parsed.data);
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (error) {
    return fail(error);
  }
}

/** Desfaz o que o Jarvis acabou de gravar. */
export async function undoProposalAction(ids: number[]): Promise<Result<{ undone: number; failed: number }>> {
  const user = await requireUser();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 50 || !ids.every(Number.isInteger)) return { ok: false, error: "Nada para desfazer." };
  try {
    const data = await undoChanges(user.id, ids);
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (error) {
    return fail(error);
  }
}

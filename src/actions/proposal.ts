"use server";

import { revalidatePath } from "next/cache";
import { withTimeout } from "@/utils/promise";
import { requireUser } from "@/lib/session";
import { startChat } from "@/lib/ai/priority";
import { loadDashboard } from "@/lib/dashboard/load";
import { mirrorLater } from "@/lib/notion/later";
import { getUpcoming } from "@/lib/sync/upcoming";
import { applyProposal, type ApplyResult, undoChanges } from "@/lib/tasks/apply";
import { plannerModel, planTasks } from "@/lib/tasks/planner";
import type { Proposal } from "@/lib/tasks/proposal";
import { type ProposalInput, proposalSchema } from "@/utils/validations/task-schema";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const fail = (error: unknown): { ok: false; error: string } => ({
  ok: false,
  error: error instanceof Error ? error.message : "Não foi possível gravar.",
});

/** Grava o que a pessoa confirmou na proposta. */
export async function applyProposalAction(input: ProposalInput): Promise<Result<ApplyResult>> {
  const user = await requireUser();
  const parsed = proposalSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "A proposta tem algum campo inválido. Confira e tente de novo." };
  try {
    const { pages, ...data } = await applyProposal(user.id, parsed.data);
    mirrorLater(user.id, pages);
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
    const { pages, ...data } = await undoChanges(user.id, ids);
    mirrorLater(user.id, pages);
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (error) {
    return fail(error);
  }
}

const MAX_REQUEST = 600;
const DRAFT_TIMEOUT_MS = 45_000;

/**
 * "Cria uma tarefa…" com a IA: ela tira o título, a área e o dia do que foi dito e deduz
 * prioridade e esforço pelo tipo da tarefa. Null quando não há IA para isso: vale a regra.
 */
export async function draftTaskAction(request: string): Promise<{ proposal: Proposal | null; reply: string } | null> {
  const user = await requireUser();
  const text = typeof request === "string" ? request.trim().slice(0, MAX_REQUEST) : "";
  if (!text) return null;
  const data = await loadDashboard(user);
  if (!data.ai.enabled || !data.taskOptions) return null;
  const model = await plannerModel(user.id, false);
  if (!model) return null;
  // O modelo local atende um pedido por vez: a conversa passa na frente do resto.
  const end = model.provider === "local" ? startChat() : () => {};
  try {
    const events = await withTimeout(getUpcoming(user), 4000, null);
    return await planTasks(model, {
      user,
      data,
      turns: [{ role: "user", content: `Criar tarefa: ${text}` }],
      events: events ?? [],
      emails: null,
      signal: AbortSignal.timeout(DRAFT_TIMEOUT_MS),
    });
  } catch (error) {
    console.warn("[tarefa nova]", error);
    return null;
  } finally {
    end();
  }
}

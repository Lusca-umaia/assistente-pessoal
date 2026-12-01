import { z } from "zod";
import type { DashboardData } from "@/app/(dashboard)/types";
import type { User } from "@/generated/prisma/client";
import { generateJson } from "@/services/ai/llm";
import { factsFor } from "./facts";
import { persona } from "./persona";
import { type StepId, stepsFor } from "./steps";

/**
 * Roteiro da apresentação.
 * - Cada seção é falada com frases montadas a partir dos dados (facts.ts):
 *   não depende da IA e não tem como errar um número.
 * - A IA escreve só a abertura: uma frase sobre o que mais importa hoje.
 *   Se ela demorar ou falhar, a apresentação segue sem essa frase.
 */

export interface BriefingStep {
  step: StepId;
  lines: string[];
}

const OPENING_TIMEOUT_MS = 20_000;

const openingSchema = z.object({ frase: z.string().trim().min(10).max(300) });

/** Seções que a IA lê para decidir o que define o dia. */
const DAY_STEPS: StepId[] = ["tarefas", "agenda"];

async function writeOpening(user: User, data: DashboardData, steps: StepId[], now: Date) {
  if (!data.ai.enabled) return null;

  const facts = steps.filter((s) => DAY_STEPS.includes(s)).flatMap((s) => factsFor(s, data, now));
  if (facts.length === 0) return null;

  try {
    const { frase } = await generateJson(
      openingSchema,
      [
        { role: "system", content: persona(user, data.address) },
        {
          role: "user",
          content: `Estes são os dados do dia:\n${facts.join("\n")}\n\nEm UMA frase de até 35 palavras, diga à pessoa o que mais importa hoje. Use apenas esses dados. Responda em JSON: {"frase": "..."}`,
        },
      ],
      { temperature: 0.6, signal: AbortSignal.timeout(OPENING_TIMEOUT_MS) },
    );
    return frase;
  } catch (error) {
    console.warn("[apresentação] abertura sem IA:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** O roteiro inteiro, na ordem em que o Jarvis fala. */
export async function buildBriefing(user: User, data: DashboardData, now = new Date()): Promise<BriefingStep[]> {
  const steps = stepsFor(data);
  const opening = await writeOpening(user, data, steps, now);

  return steps.map((step) => {
    const lines = factsFor(step, data, now);
    return { step, lines: step === "nucleo" && opening ? [...lines, opening] : lines };
  });
}

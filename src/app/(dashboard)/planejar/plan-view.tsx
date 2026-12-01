"use client";

import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { WeekAgenda } from "./_components/week-agenda";

/** Semana: os próximos sete dias, um por linha. Cadastrar tarefas fica na página Tarefas. */
export function PlanView() {
  return (
    <>
      <PageHeader
        title="Semana"
        description={
          <>
            O que está planejado para os próximos dias. Para cadastrar ou ver o que não tem data, use{" "}
            <Link href="/tarefas" className="text-hud-cyan hover:underline">
              Tarefas
            </Link>
            .
          </>
        }
      />
      <WeekAgenda />
    </>
  );
}

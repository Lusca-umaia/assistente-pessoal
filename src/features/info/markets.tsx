"use client";

import { Empty, Section } from "@/components/section";
import { useDashboard } from "@/features/dashboard/context";
import { cn } from "@/lib/utils";

export const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const compact = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 0 });

export function Markets() {
  const { data } = useDashboard();
  if (!data.quotes?.length) return <Section title="Cotações"><Empty>As cotações não responderam agora.</Empty></Section>;

  return (
    <Section title="Cotações">
      <dl className="flex flex-wrap gap-x-14 gap-y-6">
        {data.quotes.map((q) => (
          <div key={q.code}>
            <dt className="text-sm text-ink-3">{q.label}</dt>
            <dd className="wide mt-1 text-3xl tabular-nums">{q.code === "BTC" ? compact(q.value) : brl(q.value)}</dd>
            {q.changePct != null && (
              <dd className={cn("narrow mt-1 text-sm", q.changePct >= 0 ? "text-ok" : "text-late")}>
                {q.changePct >= 0 ? "subiu" : "caiu"} {Math.abs(q.changePct).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% no dia
              </dd>
            )}
          </div>
        ))}
      </dl>
    </Section>
  );
}

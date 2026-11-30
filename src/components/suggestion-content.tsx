import type { DailySuggestion } from "@/services/ai/types";

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="text-[11px] font-semibold tracking-wide text-gray-400 uppercase">{title}</h3>
      <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-gray-700 marker:text-xor-slate/50">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** Conteúdo da sugestão diária (usado no dashboard e no histórico). */
export function SuggestionContent({ suggestion }: { suggestion: DailySuggestion }) {
  return (
    <div className="space-y-6">
      <blockquote className="rounded-sm border-l-2 border-xor-lime bg-xor-lime/[0.06] p-4 text-[15px] leading-7 text-gray-800">
        {suggestion.overview}
      </blockquote>

      {suggestion.priorities.length > 0 && (
        <div>
          <h3 className="text-[11px] font-semibold tracking-wide text-gray-400 uppercase">Prioridades sugeridas</h3>
          <ol className="mt-3 space-y-3">
            {suggestion.priorities.map((p, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-xor-lime text-xs font-bold text-black">
                  {i + 1}
                </span>
                <div className="text-sm">
                  <p className="font-semibold text-gray-900">{p.title}</p>
                  {p.reason && <p className="text-gray-500">{p.reason}</p>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="grid gap-6 sm:grid-cols-2">
        <List title="Principais compromissos" items={suggestion.highlights} />
        <List title="Acompanhamento" items={suggestion.followUps} />
        <List title="Pendências anteriores" items={suggestion.pendingItems} />
        <List title="Pontos de atenção" items={suggestion.attentionPoints} />
      </div>
    </div>
  );
}

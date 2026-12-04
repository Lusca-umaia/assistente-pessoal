"use client";

import { Select } from "@/components/select";
import { readRepeat, repeatCode } from "@/lib/tasks/repeat";
import { cn } from "@/utils/cn";

/** Segunda primeiro; o rótulo curto e o nome que o leitor de tela fala. */
const WEEK = [
  [1, "S", "segunda"],
  [2, "T", "terça"],
  [3, "Q", "quarta"],
  [4, "Q", "quinta"],
  [5, "S", "sexta"],
  [6, "S", "sábado"],
  [0, "D", "domingo"],
] as const;

type Mode = "" | "d" | "dn" | "s" | "m";

const MODES: { value: Mode; label: string }[] = [
  { value: "", label: "Não repete" },
  { value: "d", label: "Todo dia" },
  { value: "dn", label: "A cada alguns dias" },
  { value: "s", label: "Dias da semana" },
  { value: "m", label: "Todo mês" },
];

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

function modeOf(code: string | null): Mode {
  const r = readRepeat(code);
  if (!r) return "";
  if (r.unit === "d") return r.every === 1 ? "d" : "dn";
  return r.unit;
}

const small = "h-8 w-14 rounded-sm border border-line bg-raise px-2 text-center text-sm text-ink [color-scheme:dark] focus:border-arc focus:outline-none disabled:opacity-50";

/**
 * Como a tarefa se repete. `date` é o dia dela: "Dias da semana" começa no dia da
 * semana dele, e "Todo mês", no dia do mês.
 */
export function RepeatPicker({ value, onChange, date, variant = "field", disabled }: {
  value: string | null;
  onChange: (value: string | null) => void;
  date: string;
  variant?: "field" | "bare";
  disabled?: boolean;
}) {
  const rule = readRepeat(value);
  const mode = modeOf(value);

  const choose = (next: Mode) => {
    if (next === "") return onChange(null);
    if (next === "d") return onChange("d");
    if (next === "dn") return onChange("d/2");
    if (next === "s") return onChange(`s:${weekdayOf(date)}`);
    onChange(`m:${Number(date.slice(8, 10))}`);
  };
  const toggle = (weekday: number) => {
    if (!rule) return;
    const weekdays = rule.weekdays.includes(weekday) ? rule.weekdays.filter((d) => d !== weekday) : [...rule.weekdays, weekday];
    // Sem nenhum dia não é repetição: fica o que estava.
    if (weekdays.length > 0) onChange(repeatCode({ ...rule, weekdays }));
  };
  const number = (text: string, min: number, max: number) => {
    const n = Number.parseInt(text, 10);
    return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : null;
  };

  return (
    <div className="space-y-2">
      <Select
        variant={variant}
        value={mode}
        onChange={(v) => choose(v as Mode)}
        disabled={disabled}
        aria-label="Repetição"
        className={cn(variant === "bare" && "text-[15px]", !mode && "text-ink-3")}
        options={MODES}
      />
      {rule && mode === "dn" && (
        <p className="flex items-center gap-2 text-sm text-ink-2">
          a cada
          <input
            type="number"
            min={2}
            max={99}
            value={rule.every}
            onChange={(e) => {
              const every = number(e.target.value, 2, 99);
              if (every) onChange(repeatCode({ ...rule, every }));
            }}
            disabled={disabled}
            aria-label="A cada quantos dias"
            className={small}
          />
          dias
        </p>
      )}
      {rule && mode === "s" && (
        <div className="space-y-2">
          <div className="flex gap-1" role="group" aria-label="Dias da semana">
            {WEEK.map(([weekday, short, name]) => {
              const on = rule.weekdays.includes(weekday);
              return (
                <button
                  key={weekday}
                  type="button"
                  onClick={() => toggle(weekday)}
                  disabled={disabled}
                  aria-pressed={on}
                  aria-label={name}
                  title={name}
                  className={cn(
                    "size-8 rounded-full border text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-arc disabled:opacity-50",
                    on ? "border-arc bg-arc text-black" : "border-line text-ink-2 hover:border-ink-3",
                  )}
                >
                  {short}
                </button>
              );
            })}
          </div>
          <p className="flex items-center gap-2 text-sm text-ink-2">
            a cada
            <input
              type="number"
              min={1}
              max={9}
              value={rule.every}
              onChange={(e) => {
                const every = number(e.target.value, 1, 9);
                if (every) onChange(repeatCode({ ...rule, every }));
              }}
              disabled={disabled}
              aria-label="A cada quantas semanas"
              className={small}
            />
            {rule.every === 1 ? "semana" : "semanas"}
          </p>
        </div>
      )}
      {rule && mode === "m" && (
        <p className="flex items-center gap-2 text-sm text-ink-2">
          no dia
          <input
            type="number"
            min={1}
            max={31}
            value={rule.monthDay}
            onChange={(e) => {
              const monthDay = number(e.target.value, 1, 31);
              if (monthDay) onChange(repeatCode({ ...rule, monthDay }));
            }}
            disabled={disabled}
            aria-label="Dia do mês"
            className={small}
          />
          {rule.every > 1 && `, a cada ${rule.every} meses`}
        </p>
      )}
    </div>
  );
}

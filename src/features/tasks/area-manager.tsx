"use client";

import { useEffect, useState, useTransition } from "react";
import { Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { addAreaAction, countAreaAction, moveAreaAction, removeAreaAction } from "@/actions/areas";
import { AreaDot, areaColor } from "@/components/area";
import { Button, IconButton } from "@/components/button";
import { inputClass, Select } from "@/components/form";
import { useDashboard } from "@/features/dashboard/context";
import { plural } from "@/lib/speech-text";
import { cn } from "@/lib/utils";
import { AREA_COLOR_LABELS, AREA_COLORS, type AreaColor, areaNameSchema, freeColor } from "@/services/tasks/areas";
import type { TaskOptions } from "@/services/tasks/proposal";

type AreaOption = TaskOptions["areas"][number];

/** Valor do seletor para deixar as tarefas sem área. */
const NO_AREA = "\u0000";

function ColorPicker({ value, onChange }: { value: AreaColor; onChange: (color: AreaColor) => void }) {
  return (
    <fieldset className="flex flex-wrap gap-1">
      <legend className="sr-only">Cor</legend>
      {AREA_COLORS.map((c) => (
        <label
          key={c}
          title={AREA_COLOR_LABELS[c]}
          className={cn(
            "flex size-8 items-center justify-center rounded-full border has-focus-visible:outline-2 has-focus-visible:outline-arc",
            value === c ? "border-ink" : "border-transparent hover:border-line",
          )}
        >
          <input type="radio" name="cor-da-area" checked={value === c} onChange={() => onChange(c)} aria-label={AREA_COLOR_LABELS[c]} className="sr-only" />
          <span className="size-4 rounded-full" style={{ background: areaColor(c) }} />
        </label>
      ))}
    </fieldset>
  );
}

function NewArea({ areas, initial, onCreated }: { areas: AreaOption[]; initial: string; onCreated?: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const [picked, setPicked] = useState<AreaColor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();
  const color = picked ?? freeColor(areas.map((a) => a.color));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = areaNameSchema.safeParse(name);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    startTransition(async () => {
      const result = await addAreaAction({ name: parsed.data, color });
      if (!result.ok) return setError(result.error);
      toast.success(`Área ${result.data} criada.`);
      setName("");
      setPicked(null);
      setError(null);
      onCreated?.(result.data);
    });
  };

  return (
    <form onSubmit={submit}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          placeholder="Nova área"
          aria-label="Nome da nova área"
          aria-invalid={error !== null}
          disabled={saving}
          className={cn(inputClass, "max-w-56 flex-1 basis-40")}
        />
        <ColorPicker value={color} onChange={setPicked} />
        <Button type="submit" busy={saving} disabled={!name.trim()}>
          Criar área
        </Button>
      </div>
      {error && <p className="mt-1.5 text-sm text-late">{error}</p>}
    </form>
  );
}

/** Apagar: com tarefas dentro, é preciso dizer para onde elas vão. */
function Removal({ area, others, onDone, onCancel }: { area: AreaOption; others: AreaOption[]; onDone: () => void; onCancel: () => void }) {
  const [count, setCount] = useState<number | null>(null);
  const [target, setTarget] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  // Conta antes de oferecer: as concluídas também perderiam a área.
  useEffect(() => {
    let alive = true;
    countAreaAction(area.name)
      .then((result) => {
        if (!alive) return;
        if (result.ok) setCount(result.data);
        else setError(result.error);
      })
      .catch(() => alive && setError("Não foi possível contar as tarefas. Tente de novo."));
    return () => {
      alive = false;
    };
  }, [area.name]);

  const remove = () =>
    startTransition(async () => {
      setError(null);
      try {
        if (count! > 0 && target !== NO_AREA) {
          for (let missing = count!; missing > 0; ) {
            setLeft(missing);
            const result = await moveAreaAction(area.name, target);
            if (!result.ok) return setError(result.error);
            if (result.data.moved === 0) break;
            missing = result.data.left;
          }
        }
        const result = await removeAreaAction(area.name, target === NO_AREA);
        if (!result.ok) return setError(result.error);
        toast.success(`Área ${area.name} apagada.`);
        onDone();
      } catch {
        setError("A conexão caiu no meio. O que já mudou continua valendo; tente de novo.");
      } finally {
        setLeft(null);
      }
    });

  return (
    <div className="pb-4 pl-5">
      {count === null ? (
        !error && <p role="status" className="text-sm text-ink-3">Contando as tarefas…</p>
      ) : (
        <p className="max-w-prose text-sm text-ink-2">
          {count === 0 ? "Nenhuma tarefa está nesta área." : `${plural(count, "tarefa está", "tarefas estão")} nesta área, contando as concluídas.`} Não dá para
          desfazer, e visões do Notion que filtram por ela deixam de achar.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-late">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {count !== null && count > 0 && (
          <Select value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy} aria-label="Para onde vão as tarefas" className="h-9 w-auto">
            <option value="">Para onde vão as tarefas?</option>
            {others.map((a) => (
              <option key={a.name} value={a.name}>
                Passar para {a.name}
              </option>
            ))}
            <option value={NO_AREA}>Deixar sem área</option>
          </Select>
        )}
        {count !== null && (
          <Button variant="danger" onClick={remove} busy={busy} disabled={count > 0 && target === ""}>
            {left !== null ? `Faltam ${left}` : "Apagar área"}
          </Button>
        )}
        <Button onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

interface Props {
  /** Nome já preenchido para a área nova. */
  initialName?: string;
  onCreated?: (name: string) => void;
  onRemoved?: (name: string) => void;
  onClose: () => void;
}

/** Criar e apagar as áreas da base, direto no Notion. */
export function AreaManager({ initialName = "", onCreated, onRemoved, onClose }: Props) {
  const { data } = useDashboard();
  const [removing, setRemoving] = useState<string | null>(null);
  const areas = data.taskOptions?.areas ?? [];

  return (
    <section aria-label="Áreas" className="appear max-w-2xl">
      <div className="mb-3 flex items-center">
        <h3 className="text-[15px] font-semibold text-ink">Áreas</h3>
        <IconButton label="Fechar áreas" onClick={onClose} className="ml-auto">
          <XIcon />
        </IconButton>
      </div>
      <NewArea areas={areas} initial={initialName} onCreated={onCreated} />
      <ul className="mt-4 divide-y">
        {areas.map((a) => {
          const open = data.tasks.open.filter((t) => t.area === a.name).length;
          return (
            <li key={a.name}>
              <div className="flex items-center gap-3 py-1.5">
                <AreaDot color={a.color} />
                <span className="min-w-0 truncate text-[15px] text-ink">{a.name}</span>
                <span className="text-sm text-ink-3">{open > 0 ? `${open} em aberto` : ""}</span>
                <IconButton label={`Apagar a área ${a.name}`} onClick={() => setRemoving(a.name)} disabled={removing === a.name} className="ml-auto hover:text-late">
                  <Trash2Icon />
                </IconButton>
              </div>
              {removing === a.name && (
                <Removal
                  area={a}
                  others={areas.filter((o) => o.name !== a.name)}
                  onDone={() => {
                    setRemoving(null);
                    onRemoved?.(a.name);
                  }}
                  onCancel={() => setRemoving(null)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { addAreaAction, countAreaAction, moveAreaAction, removeAreaAction, saveAreaOrderAction } from "@/actions/areas";
import { AreaDot, areaColor } from "@/components/area";
import { Button, IconButton } from "@/components/button";
import { inputClass, Select } from "@/components/form";
import { useDashboard } from "@/features/dashboard/context";
import { plural } from "@/lib/speech-text";
import { cn } from "@/lib/utils";
import { AREA_COLOR_LABELS, AREA_COLORS, type AreaColor, areaNameSchema, areaRank, freeColor } from "@/services/tasks/areas";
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
      if (result.warning) toast.warning(result.warning);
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
  const { data } = useDashboard();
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
        if (result.warning) toast.warning(result.warning);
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
          desfazer{data.notion.configured ? ", e a área também sai da base do Notion" : ""}.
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

/** A ordem de importância. Aparece na hora e é gravada ao fundo. */
function useAreaOrder() {
  const { data } = useDashboard();
  const [areas, reorder] = useOptimistic(data.taskOptions?.areas ?? [], (current, names: string[]) =>
    [...current].sort((a, b) => areaRank(names, a.name) - areaRank(names, b.name)),
  );
  const [, startTransition] = useTransition();

  const save = (names: string[]) =>
    startTransition(async () => {
      reorder(names);
      try {
        const result = await saveAreaOrderAction(names);
        if (!result.ok) toast.error(result.error);
      } catch {
        toast.error("Não foi possível gravar a ordem.");
      }
    });
  return { areas, save };
}

/** A lista com `name` na posição `to`. */
function moved(names: string[], name: string, to: number) {
  const rest = names.filter((n) => n !== name);
  return [...rest.slice(0, to), name, ...rest.slice(to)];
}

interface Props {
  /** Nome já preenchido para a área nova. */
  initialName?: string;
  onCreated?: (name: string) => void;
  onRemoved?: (name: string) => void;
  onClose: () => void;
}

/** Criar e apagar as áreas (e, com o Notion, as opções da base de lá), e dizer quais importam mais. */
export function AreaManager({ initialName = "", onCreated, onRemoved, onClose }: Props) {
  const { data } = useDashboard();
  const [removing, setRemoving] = useState<string | null>(null);
  const { areas, save } = useAreaOrder();
  const [drag, setDrag] = useState<{ name: string; names: string[] } | null>(null);
  const [said, setSaid] = useState("");
  const shown = drag ? [...areas].sort((a, b) => areaRank(drag.names, a.name) - areaRank(drag.names, b.name)) : areas;

  const move = (name: string, to: number, button: HTMLElement) => {
    save(moved(areas.map((a) => a.name), name, to));
    setSaid(`${name}: posição ${to + 1} de ${areas.length}`);
    // Mudar de lugar na lista tira o foco do botão.
    requestAnimationFrame(() => button.focus());
  };

  return (
    <section aria-label="Áreas" className="appear max-w-2xl">
      <div className="mb-3 flex items-center">
        <h3 className="text-[15px] font-semibold text-ink">Áreas</h3>
        <IconButton label="Fechar áreas" onClick={onClose} className="ml-auto">
          <XIcon />
        </IconButton>
      </div>
      <NewArea areas={areas} initial={initialName} onCreated={onCreated} />
      {areas.length > 1 && (
        <p className="mt-5 max-w-prose text-sm text-ink-3">
          As que mais importam, em cima. A ordem desempata o que fazer agora e a semana; prazo e prioridade continuam na frente.
        </p>
      )}
      <p role="status" className="sr-only">
        {said}
      </p>
      <ul className="mt-3 divide-y">
        {shown.map((a, i) => {
          const open = data.tasks.open.filter((t) => t.area === a.name).length;
          return (
            <li
              key={a.name}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                if (drag.name !== a.name && drag.names[i] === a.name) setDrag({ ...drag, names: moved(drag.names, drag.name, i) });
              }}
              onDrop={(e) => {
                if (!drag) return;
                e.preventDefault();
                save(drag.names);
                setDrag(null);
              }}
              className={cn(drag?.name === a.name && "opacity-40")}
            >
              <div
                draggable={areas.length > 1 && removing === null}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", a.name);
                  setDrag({ name: a.name, names: areas.map((x) => x.name) });
                }}
                onDragEnd={() => setDrag(null)}
                className="flex items-center gap-3 py-1.5"
              >
                {areas.length > 1 && <GripVerticalIcon aria-hidden className="size-4 shrink-0 cursor-grab text-ink-3 max-sm:hidden" />}
                <AreaDot color={a.color} />
                <span className="min-w-0 truncate text-[15px] text-ink">{a.name}</span>
                <span className="shrink-0 text-sm text-ink-3">{open > 0 ? `${open} em aberto` : ""}</span>
                <span className="ml-auto flex shrink-0">
                  {areas.length > 1 && (
                    <>
                      <IconButton label={`Subir ${a.name}`} onClick={(e) => move(a.name, i - 1, e.currentTarget)} disabled={i === 0}>
                        <ArrowUpIcon />
                      </IconButton>
                      <IconButton label={`Descer ${a.name}`} onClick={(e) => move(a.name, i + 1, e.currentTarget)} disabled={i === areas.length - 1}>
                        <ArrowDownIcon />
                      </IconButton>
                    </>
                  )}
                  <IconButton label={`Apagar a área ${a.name}`} onClick={() => setRemoving(a.name)} disabled={removing === a.name} className="hover:text-late">
                    <Trash2Icon />
                  </IconButton>
                </span>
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

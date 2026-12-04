"use client";

import { Controller } from "react-hook-form";
import { Button } from "@/components/button";
import { Field, inputClass } from "@/components/form";
import { Select } from "@/components/select";
import { useDashboard } from "@/context/dashboard-context";
import { useFormTask } from "@/context/form-task-context";
import { durationLabel, estimate } from "@/lib/focus/plan";
import { MAX_MINUTES, MIN_MINUTES } from "@/lib/tasks/proposal";
import { RepeatPicker } from "./repeat-picker";

/**
 * Edição na própria linha. As suas tarefas têm todos os campos; as que vieram
 * de reunião só têm texto e dia. Enter salva, Esc cancela.
 */
export function TaskEditForm() {
  const { data } = useDashboard();
  const { form, task, local, saving, submit, cancel } = useFormTask();
  const {
    register,
    control,
    watch,
    formState: { errors },
  } = form;
  const options = data.taskOptions;

  return (
    <form
      className="space-y-4 rounded-md border border-line p-4"
      onSubmit={submit}
      // Esc dentro de uma lista aberta só fecha a lista.
      onKeyDown={(e) => e.key === "Escape" && !(e.target as HTMLElement).closest('[role="listbox"]') && cancel()}
    >
      <Field label="Tarefa" error={errors.title?.message}>
        <input autoFocus {...register("title")} aria-invalid={Boolean(errors.title)} className={inputClass} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {local && (
          <Field label="Área">
            <Controller
              control={control}
              name="area"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  options={[{ value: "", label: "Sem área" }, ...options.areas.map((a) => ({ value: a.name, label: a.name }))]}
                />
              )}
            />
          </Field>
        )}
        <Field label={local ? "Quando" : "Dia"} error={errors.when?.message} hint={!watch("when") ? "Sem dia, fica em “Sem data”." : undefined}>
          <input type="date" {...register("when")} className={inputClass} />
        </Field>
        {local && (
          <>
            <Field label="Prazo" error={errors.due?.message}>
              <input type="date" {...register("due")} aria-invalid={Boolean(errors.due)} className={inputClass} />
            </Field>
            <Field label="Prioridade">
              <Controller
                control={control}
                name="priority"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    options={[{ value: "", label: "Sem prioridade" }, ...options.priorities.map((p) => ({ value: p, label: p }))]}
                  />
                )}
              />
            </Field>
            <Field label="Duração (min)" error={errors.minutes?.message} hint={!watch("minutes") ? `Vazio: estimada em ${durationLabel(estimate({ ...task, minutes: null }, data.rhythm))}.` : undefined}>
              <input
                type="number"
                inputMode="numeric"
                min={MIN_MINUTES}
                max={MAX_MINUTES}
                step={5}
                {...register("minutes")}
                aria-label="Duração em minutos"
                aria-invalid={Boolean(errors.minutes)}
                className={inputClass}
              />
            </Field>
            <Field label="Horário" error={errors.time?.message} hint={!watch("time") ? "Vazio: é para fazer no dia, sem hora." : undefined}>
              <input type="time" step={300} {...register("time")} aria-label="Horário marcado" aria-invalid={Boolean(errors.time)} className={inputClass} />
            </Field>
            {/* Não é um <label>: os dias da semana são botões. */}
            <div className="min-w-0 sm:col-span-2">
              <span className="mb-1.5 block text-sm text-ink-2">Repetição</span>
              <Controller
                control={control}
                name="repeat"
                render={({ field }) => <RepeatPicker value={field.value} onChange={field.onChange} date={watch("when") || data.today} />}
              />
              {errors.repeat?.message && <span className="mt-1.5 block text-sm text-late">{errors.repeat.message}</span>}
            </div>
          </>
        )}
      </div>

      <div className="flex gap-2">
        <Button type="submit" variant="primary" busy={saving}>
          Salvar
        </Button>
        <Button onClick={cancel} disabled={saving}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveProfileAction } from "@/actions/profile";
import { Button } from "@/components/button";
import { Choice, Field, inputClass, Select, Toggle } from "@/components/form";
import { Section } from "@/components/section";
import type { ProfileErrors, ProfileValues } from "@/lib/profile";
import { FOCUS_TIME_LABELS, FOCUS_TIMES } from "@/lib/rhythm";
import { cn } from "@/lib/utils";
import { durationLabel } from "@/services/focus/plan";

type TextField = { [K in keyof ProfileValues]: ProfileValues[K] extends string ? K : never }[keyof ProfileValues];

/** Da segunda ao domingo. */
const WEEKDAYS = [
  [1, "seg", "Segunda"],
  [2, "ter", "Terça"],
  [3, "qua", "Quarta"],
  [4, "qui", "Quinta"],
  [5, "sex", "Sexta"],
  [6, "sáb", "Sábado"],
  [0, "dom", "Domingo"],
] as const;

const SESSIONS = [25, 45, 60, 90, 120, 150, 180];
const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);

/** As opções, mais o valor atual se ele não estiver entre elas. */
const withCurrent = (options: number[], current: string) => [...new Set([...options, Number(current)])].sort((a, b) => a - b);

function RestDays({ value, error, onChange }: { value: number[]; error?: string; onChange: (days: number[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm text-ink-2">Dias de descanso</legend>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAYS.map(([id, short, label]) => (
          <label
            key={id}
            className="rounded-md border border-line px-2 py-2 text-sm text-ink-2 sm:px-3 hover:border-ink-3 has-checked:border-ink has-checked:bg-raise has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-arc"
          >
            <input
              type="checkbox"
              aria-label={label}
              checked={value.includes(id)}
              onChange={(e) => onChange(e.target.checked ? [...value, id] : value.filter((d) => d !== id))}
              className="sr-only"
            />
            {short}
          </label>
        ))}
      </div>
      {error && <p className="mt-1.5 text-sm text-late">{error}</p>}
    </fieldset>
  );
}

/** O perfil, no primeiro acesso e nos ajustes. */
export function ProfileForm({ initial, firstAccess = false }: { initial: ProfileValues; firstAccess?: boolean }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [saving, startTransition] = useTransition();

  const set = <K extends keyof ProfileValues>(field: K, value: ProfileValues[K]) => {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  /** O que um campo de texto precisa para ficar ligado ao formulário. */
  const bind = (field: TextField) => ({
    value: values[field],
    "aria-invalid": Boolean(errors[field]),
    className: inputClass,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(field, e.target.value as never),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const result = await saveProfileAction(values);
      if (!result.ok) {
        setErrors(result.errors);
        toast.error("Confira os campos marcados.");
        return;
      }
      if (firstAccess) router.push("/");
      else toast.success("Perfil salvo.");
    });
  };

  return (
    <form onSubmit={submit} className="space-y-12">
      <Section title="Você">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Como prefere ser chamado" error={errors.displayName}>
            <input {...bind("displayName")} />
          </Field>
          <Field label="Apelidos" hint="Como aparece nas reuniões, separados por vírgula." error={errors.nicknames}>
            <input {...bind("nicknames")} />
          </Field>
        </div>
      </Section>

      <Section title="Trabalho ou estudo">
        <p className="mb-4 max-w-prose text-sm text-ink-3">É o que diz ao Jarvis o que importa para você numa reunião e quais tarefas são suas.</p>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Cargo" error={errors.role}>
            <input {...bind("role")} />
          </Field>
          <Field label="Time" error={errors.team}>
            <input {...bind("team")} />
          </Field>
          <Field label="Área" error={errors.area}>
            <input {...bind("area")} />
          </Field>
          <Field label="Projetos e responsabilidades" error={errors.projects} className="sm:col-span-3">
            <textarea rows={4} {...bind("projects")} className={cn(inputClass, "h-auto py-2.5 leading-6")} />
          </Field>
        </div>
      </Section>

      <Section title="Expediente">
        <div className="grid max-w-sm grid-cols-2 gap-5">
          <Field label="Começa às" error={errors.workStart}>
            <input type="time" {...bind("workStart")} />
          </Field>
          <Field label="Termina às" error={errors.workEnd}>
            <input type="time" {...bind("workEnd")} />
          </Field>
        </div>
        <p className="mt-2 text-sm text-ink-3">Depois do fim, o Jarvis convida a fechar o dia.</p>
      </Section>

      {!firstAccess && (
        <>
          <Section title="Seu ritmo">
            <p className="mb-4 max-w-prose text-sm text-ink-3">
              As tarefas profundas vão para o seu melhor horário, e organizar a semana respeita o limite, contando os compromissos, e o descanso. O que vence continua na frente.
            </p>
            <div className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-3">
                <Field label="Melhor horário para foco" error={errors.focusTime}>
                  <Select {...bind("focusTime")}>
                    {FOCUS_TIMES.map((t) => (
                      <option key={t} value={t}>
                        {FOCUS_TIME_LABELS[t]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Uma sessão de foco dura" error={errors.focusMinutes}>
                  <Select {...bind("focusMinutes")}>
                    {withCurrent(SESSIONS, values.focusMinutes).map((m) => (
                      <option key={m} value={m}>
                        {durationLabel(m)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Limite por dia" error={errors.maxHours}>
                  <Select {...bind("maxHours")}>
                    {withCurrent(HOURS, values.maxHours).map((h) => (
                      <option key={h} value={h}>
                        {durationLabel(h * 60)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <RestDays value={values.restDays} error={errors.restDays} onChange={(days) => set("restDays", days)} />
            </div>
          </Section>

          <Section title="Sobre você">
            <p className="mb-4 max-w-prose text-sm text-ink-3">
              O Jarvis usa na conversa e, quando é o Gemini que escreve, nas falas da apresentação. Conte só o que quiser que ele leve em conta.
            </p>
            <div className="space-y-5">
              <Field label="Objetivos" error={errors.aboutGoals}>
                <textarea rows={2} maxLength={600} placeholder="O que você quer alcançar este ano, por exemplo" {...bind("aboutGoals")} className={cn(inputClass, "h-auto py-2.5 leading-6")} />
              </Field>
              <Field label="Seu jeito e seus gostos" error={errors.aboutMe}>
                <textarea rows={3} maxLength={600} placeholder="O que faz você render, o que tira o ânimo, do que gosta" {...bind("aboutMe")} className={cn(inputClass, "h-auto py-2.5 leading-6")} />
              </Field>
              <Field label="O que evitar" error={errors.aboutAvoid}>
                <textarea rows={2} maxLength={600} placeholder="Assuntos ou jeitos de falar que incomodam" {...bind("aboutAvoid")} className={cn(inputClass, "h-auto py-2.5 leading-6")} />
              </Field>
              <Toggle
                label="O Gemini pode ler"
                hint="Desligado, estes três textos ficam com o modelo deste computador, e o Gemini responde sem eles."
                checked={values.aboutShared}
                onChange={(checked) => set("aboutShared", checked)}
              />
              <Choice
                name="tom"
                legend="Como o Jarvis fala com você"
                value={values.tone}
                onChange={(tone) => set("tone", tone)}
                options={[
                  { value: "padrao", title: "Como ele é", text: "Formal, sereno e com humor seco." },
                  { value: "direto", title: "Mais direto", text: "Menos palavras e quase sem ironia." },
                  { value: "acolhedor", title: "Mais acolhedor", text: "Mais calor e paciência." },
                  { value: "espirituoso", title: "Mais espirituoso", text: "Mais humor, fora dos assuntos sérios." },
                ]}
              />
            </div>
          </Section>
        </>
      )}

      <Section title="Resumos de reunião">
        <Choice
          name="detalhe"
          legend="Tamanho"
          value={values.summaryDetail}
          onChange={(v) => set("summaryDetail", v)}
          options={[
            { value: "curto", title: "Curto", text: "De 2 a 4 frases." },
            { value: "detalhado", title: "Detalhado", text: "De 6 a 10 frases." },
          ]}
        />
      </Section>

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" variant="primary" busy={saving}>
          {firstAccess ? "Concluir" : "Salvar"}
        </Button>
        {!firstAccess && <p className="text-sm text-ink-3">As reuniões já resumidas mudam na próxima atualização.</p>}
      </div>
    </form>
  );
}

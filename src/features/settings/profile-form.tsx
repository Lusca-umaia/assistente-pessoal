"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveProfileAction } from "@/actions/profile";
import { Button } from "@/components/button";
import { Choice, Field, inputClass } from "@/components/form";
import { Section } from "@/components/section";
import type { ProfileErrors, ProfileValues } from "@/lib/profile";
import { cn } from "@/lib/utils";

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
  const bind = (field: Exclude<keyof ProfileValues, "summaryDetail">) => ({
    value: values[field],
    "aria-invalid": Boolean(errors[field]),
    className: inputClass,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(field, e.target.value),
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
        {!firstAccess && <p className="text-sm text-ink-3">Vale a partir da próxima atualização das reuniões.</p>}
      </div>
    </form>
  );
}

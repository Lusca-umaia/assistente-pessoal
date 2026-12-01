"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useProfileForm } from "./context";
import type { ProfileValues } from "./types";

/** Campo de texto ligado ao contexto do formulário. */
function Field({
  name,
  label,
  hint,
  placeholder,
  type = "text",
  multiline = false,
}: {
  name: keyof ProfileValues;
  label: string;
  hint?: string;
  placeholder?: string;
  type?: string;
  multiline?: boolean;
}) {
  const { values, errors, setField } = useProfileForm();
  const props = {
    id: name,
    value: values[name],
    placeholder,
    "aria-invalid": !!errors[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setField(name, e.target.value as ProfileValues[typeof name]),
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      {multiline ? <Textarea rows={4} {...props} /> : <Input type={type} {...props} />}
      {errors[name] ? (
        <p className="text-xs text-destructive">{errors[name]}</p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

function FormSection({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-6 md:grid-cols-3">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="space-y-5 md:col-span-2">{children}</div>
    </div>
  );
}

export function ProfileForm() {
  const { values, setField, submit, isSaving, isOnboarding } = useProfileForm();

  return (
    <form
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <FormSection
        title="Quem é você"
        description="A IA usa seu nome e apelidos para separar as suas tarefas das de outras pessoas nas transcrições."
      >
        <Field name="displayName" label="Como prefere ser chamado" placeholder="Ex.: Lucas" />
        <Field
          name="nicknames"
          label="Apelidos e variações do nome"
          placeholder="Ex.: Lu, Lucas Maia, Maia"
          hint="Como aparece nas reuniões, separado por vírgula."
        />
      </FormSection>

      <Separator />

      <FormSection
        title="Seu trabalho"
        description="Ajuda a destacar o que é relevante para você em cada reunião."
      >
        <Field name="role" label="Cargo" placeholder="Ex.: Desenvolvedor front-end" />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field name="team" label="Time" placeholder="Ex.: Pagamentos" />
          <Field name="area" label="Área" placeholder="Ex.: Engenharia" />
        </div>
        <Field
          name="projects"
          label="Projetos e responsabilidades"
          multiline
          placeholder="Ex.: Responsável pelo checkout web; acompanho a migração do gateway; reviso PRs do time."
        />
      </FormSection>

      <Separator />

      <FormSection title="Preferências" description="Como você quer receber os resumos e a sugestão do dia.">
        <div className="space-y-3">
          <Label>Nível de detalhe do resumo</Label>
          <RadioGroup
            value={values.summaryDetail}
            onValueChange={(v) => setField("summaryDetail", v as ProfileValues["summaryDetail"])}
            className="grid gap-3 sm:grid-cols-2"
          >
            {[
              { value: "curto", title: "Curto", text: "2 a 4 frases, direto ao ponto." },
              { value: "detalhado", title: "Detalhado", text: "6 a 10 frases, com mais contexto." },
            ].map((o) => (
              <Label
                key={o.value}
                htmlFor={`detail-${o.value}`}
                className="flex cursor-pointer items-start gap-3 rounded-lg border p-4 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
              >
                <RadioGroupItem id={`detail-${o.value}`} value={o.value} className="mt-0.5" />
                <span>
                  <span className="block text-sm font-medium">{o.title}</span>
                  <span className="block text-sm text-muted-foreground">{o.text}</span>
                </span>
              </Label>
            ))}
          </RadioGroup>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field name="workStart" label="Início do expediente" type="time" />
          <Field name="workEnd" label="Fim do expediente" type="time" />
        </div>
      </FormSection>

      <div className="flex justify-end gap-3 border-t pt-6">
        <Button type="submit" disabled={isSaving}>
          {isSaving ? "Salvando..." : isOnboarding ? "Concluir cadastro" : "Salvar alterações"}
        </Button>
      </div>
    </form>
  );
}

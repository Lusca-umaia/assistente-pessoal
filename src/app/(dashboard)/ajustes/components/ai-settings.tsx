"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Controller } from "react-hook-form";
import { chooseLocalAiAction } from "@/actions/ai";
import { Button } from "@/components/button";
import { Choice, Field, inputClass, Toggle } from "@/components/form";
import { Select } from "@/components/select";
import { Section } from "@/components/section";
import { cn } from "@/utils/cn";
import type { AiSettings as Settings } from "@/lib/integrations/settings";
import type { IntegrationView } from "@/lib/integrations/status";
import { useConnection } from "@/app/(dashboard)/ajustes/hooks/use-connection";
import { type AiStatus, FormGeminiProvider, useFormGemini } from "@/context/form-gemini-context";

/** Chave, modelo e permissões do Gemini. O estado fica em FormGeminiProvider. */
function GeminiForm() {
  const { form, status, models, error, hasKey, searching, saving, forgetting, keyChanged, search, submit, forget } = useFormGemini();
  const {
    register,
    control,
    watch,
    formState: { errors },
  } = form;
  const busy = searching || saving || forgetting;
  const model = watch("model");
  const planner = watch("planner");
  const fallback = watch("fallback");

  const options = models ?? (status.geminiModel ? [{ id: status.geminiModel, label: status.geminiModel, hint: null }] : []);
  const selected = options.find((m) => m.id === model);

  return (
    <form onSubmit={submit} noValidate className="space-y-10">
      <Section title="Chave e modelo">
        <div className="max-w-xl space-y-4">
          <div className="flex items-end gap-2">
            <Field label="Chave da API" error={errors.key?.message} className="flex-1">
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                {...register("key", { onChange: keyChanged })}
                aria-invalid={Boolean(errors.key)}
                placeholder={status.keyMasked ? `Em uso: ${status.keyMasked}` : "Cole a chave"}
                className={inputClass}
              />
            </Field>
            <Button onClick={search} busy={searching} disabled={busy || !hasKey} className="h-10">
              Buscar modelos
            </Button>
          </div>
          <p className="text-sm text-ink-3">
            Crie uma no{" "}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-ink">
              Google AI Studio
            </a>
            . Ela fica só neste computador.
            {status.keySource === "env" && " A atual vem do arquivo .env.local."}
            {status.keySource === "app" && (
              <>
                {" "}
                <button type="button" onClick={forget} disabled={busy} className="text-late underline underline-offset-4 disabled:opacity-40">
                  Apagar a chave
                </button>
              </>
            )}
          </p>
          {options.length > 0 && (
            <Field label="Modelo" hint={selected?.hint} error={errors.model?.message}>
              <Controller
                control={control}
                name="model"
                render={({ field }) => (
                  <Select value={field.value} onChange={field.onChange} onBlur={field.onBlur} options={options.map((m) => ({ value: m.id, label: m.label }))} />
                )}
              />
            </Field>
          )}
        </div>
      </Section>

      <Section title="O que ele pode fazer">
        <div className="space-y-5 pt-1">
          <Controller
            control={control}
            name="allowPrivate"
            render={({ field }) => (
              <Toggle
                label="Ler e-mails e reuniões"
                hint={`Desligado, os e-mails, as transcrições e os resumos de reuniões anteriores ${status.localBlocked ? "ficam sem IA" : "ficam com o modelo deste computador"}. No plano grátis, o Google pode usar o que recebe para melhorar os produtos, com leitura por pessoas.`}
                checked={field.value}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name="fallback"
            render={({ field }) => (
              <Toggle
                label="Passar a vez ao modelo deste computador se falhar"
                hint={status.localBlocked ? "Não vale agora: a voz avançada ocupa a placa de vídeo." : "Sem internet ou sem cota, o Jarvis continua, mais devagar. Desligado, ele usa textos prontos."}
                checked={field.value && !status.localBlocked}
                disabled={status.localBlocked}
                onChange={field.onChange}
              />
            )}
          />
        </div>
      </Section>

      <Section title="Pedidos sobre tarefas">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Quem interpreta" className="w-64">
            <Controller
              control={control}
              name="planner"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onChange={(v) => field.onChange(v === "local" ? "local" : "gemini")}
                  onBlur={field.onBlur}
                  options={[
                    { value: "gemini", label: "Gemini" },
                    { value: "local", label: "Modelo deste computador", disabled: status.localBlocked },
                  ]}
                />
              )}
            />
          </Field>
          {planner === "gemini" && (
            <Field label="Pedidos por dia" error={errors.planLimit?.message} className="w-32">
              <input type="number" min={1} max={100} {...register("planLimit")} aria-invalid={Boolean(errors.planLimit)} className={cn(inputClass, "tabular-nums")} />
            </Field>
          )}
        </div>
        <p className="mt-3 max-w-prose text-sm leading-5 text-ink-3">
          Ele propõe criar, remarcar, mudar e apagar tarefas, com a duração de cada uma, e nada é gravado sem você confirmar; tudo dá para desfazer. Com “cria uma tarefa…”,
          a ficha abre na hora e a IA completa em seguida, o que também conta como pedido. Passado o limite,{" "}
          {fallback && !status.localBlocked ? "o modelo deste computador assume" : "ele avisa, e até o dia seguinte vale só o que a regra entende"}. Concluir, adiar e desfazer não usam IA.
        </p>
      </Section>

      <div className="space-y-3">
        {error && (
          <p role="alert" className="text-[15px] text-late">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" busy={saving} disabled={busy || !hasKey || !model}>
          Testar e salvar
        </Button>
        <p className="max-w-prose text-sm leading-5 text-ink-3">
          Vão para o Google as suas perguntas, o seu perfil, tarefas, compromissos, a anotação do dia e notícias. O que você escreveu em “Sobre você” só vai se for liberado em Perfil. O Jarvis pede para ele não
          guardar as conversas.
        </p>
      </div>
    </form>
  );
}

/** Quem pensa pelo Jarvis: o modelo deste computador ou o Gemini. */
export function AiSettings({ view, status }: { view: IntegrationView; status: AiStatus }) {
  const router = useRouter();
  const [provider, setProvider] = useState(status.provider);
  const [pending, startTransition] = useTransition();
  const connection = useConnection("ia", "Inteligência");
  const on = view.state !== "disconnected";

  // O local vale na hora; o Gemini, depois de testar a chave.
  const choose = (next: Settings["provider"]) => {
    setProvider(next);
    if (next === "gemini" || status.provider === "local") return;
    startTransition(async () => {
      const result = await chooseLocalAiAction();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("O Jarvis agora usa o modelo deste computador.");
      router.refresh();
    });
  };

  return (
    <div className="space-y-10">
      <div>
        <Toggle
          label="Usar inteligência artificial"
          hint="Escreve as falas, responde na conversa, entende os pedidos sobre tarefas, separa os e-mails úteis e resume as reuniões. Sem ela, o Jarvis fala com textos prontos e entende só os comandos."
          checked={on}
          disabled={connection.pending}
          onChange={(next) => (next ? connection.connect() : connection.disconnect())}
        />
        {view.error && <p className="mt-2 pl-12 text-sm text-late">{view.error}</p>}
      </div>

      {on && (
        <>
          <Choice
            name="provedor"
            legend="Modelo"
            value={provider}
            disabled={pending}
            onChange={choose}
            options={[
              { value: "local", title: `Neste computador, ${status.localModel}`, text: status.localBlocked
                  ? "Desligado pela voz avançada. Escolher este troca a voz pela do Piper."
                  : "Privado e sem limite de uso. Mais lento, com respostas mais simples." },
              { value: "gemini", title: "Gemini", text: "Na nuvem do Google. Mais rápido e capaz, com limite de uso." },
            ]}
          />
          {provider === "gemini" && (
            <FormGeminiProvider status={status}>
              <GeminiForm />
            </FormGeminiProvider>
          )}
        </>
      )}
    </div>
  );
}

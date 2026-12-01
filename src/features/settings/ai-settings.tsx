"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { chooseLocalAiAction, forgetGeminiKeyAction, listGeminiModelsAction, saveGeminiAction } from "@/actions/ai";
import { Button } from "@/components/button";
import { Choice, Field, inputClass, Select, Toggle } from "@/components/form";
import { Section } from "@/components/section";
import { cn } from "@/lib/utils";
import type { GeminiModel } from "@/services/ai/gemini";
import type { AiSettings as Settings } from "@/services/integrations/settings";
import type { IntegrationView } from "@/services/integrations/status";
import { useConnection } from "./use-connection";

interface AiStatus extends Settings {
  /** A voz avançada está em uso e ocupa a placa de vídeo. */
  localBlocked: boolean;
  localModel: string;
  /** Chave já disponível, mascarada. */
  keyMasked: string | null;
  keySource: "app" | "env" | null;
}

function GeminiForm({ status }: { status: AiStatus }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [models, setModels] = useState<GeminiModel[] | null>(null);
  const [model, setModel] = useState(status.geminiModel ?? "");
  const [allowPrivate, setAllowPrivate] = useState(status.allowPrivate);
  const [fallback, setFallback] = useState(status.fallback);
  const [planner, setPlanner] = useState(status.planner);
  const [planLimit, setPlanLimit] = useState(String(status.planLimit));
  const [error, setError] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const [saving, startSave] = useTransition();
  const [forgetting, startForget] = useTransition();
  const hasKey = key.trim() !== "" || status.keyMasked !== null;
  const busy = searching || saving || forgetting;

  const search = () =>
    startSearch(async () => {
      setError(null);
      const result = await listGeminiModelsAction(key);
      if (!result.ok) return setError(result.error);
      setModels(result.data);
      if (!result.data.some((m) => m.id === model)) setModel(result.data[0]?.id ?? "");
    });

  const save = () =>
    startSave(async () => {
      setError(null);
      const result = await saveGeminiAction({ key, model, allowPrivate, fallback, planner, planLimit: Number(planLimit) });
      if (!result.ok) return setError(result.error);
      toast.success(`O Jarvis agora usa ${result.data}.`);
      setKey("");
      router.refresh();
    });

  const forget = () =>
    startForget(async () => {
      const result = await forgetGeminiKeyAction();
      if (!result.ok) return setError(result.error);
      toast.success("Chave apagada. O Jarvis voltou a usar o modelo deste computador.");
      router.refresh();
    });

  const options = models ?? (status.geminiModel ? [{ id: status.geminiModel, label: status.geminiModel, hint: null }] : []);
  const selected = options.find((m) => m.id === model);

  return (
    <div className="space-y-10">
      <Section title="Chave e modelo">
        <div className="max-w-xl space-y-4">
          <div className="flex items-end gap-2">
            <Field label="Chave da API" className="flex-1">
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                  setModels(null);
                  setError(null);
                }}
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
            {status.keySource === "env" && " A atual vem do arquivo .env."}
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
            <Field label="Modelo" hint={selected?.hint}>
              <Select value={model} onChange={(e) => setModel(e.target.value)}>
                {options.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </Section>

      <Section title="O que ele pode fazer">
        <div className="space-y-5 pt-1">
          <Toggle
            label="Ler e-mails e reuniões"
            hint={`Desligado, e-mails e transcrições ${status.localBlocked ? "ficam sem IA" : "ficam com o modelo deste computador"}. No plano grátis, o Google pode usar o que recebe para melhorar os produtos, com leitura por pessoas.`}
            checked={allowPrivate}
            onChange={setAllowPrivate}
          />
          <Toggle
            label="Passar a vez ao modelo deste computador se falhar"
            hint={status.localBlocked ? "Não vale agora: a voz avançada ocupa a placa de vídeo." : "Sem internet ou sem cota, o Jarvis continua, mais devagar. Desligado, ele usa textos prontos."}
            checked={fallback && !status.localBlocked}
            disabled={status.localBlocked}
            onChange={setFallback}
          />
        </div>
      </Section>

      <Section title="Pedidos livres sobre tarefas">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Quem interpreta" className="w-64">
            <Select value={planner} onChange={(e) => setPlanner(e.target.value === "local" ? "local" : "gemini")}>
              <option value="gemini">Gemini</option>
              <option value="local" disabled={status.localBlocked}>
                Modelo deste computador
              </option>
            </Select>
          </Field>
          {planner === "gemini" && (
            <Field label="Pedidos por dia" className="w-32">
              <input type="number" min={1} max={100} value={planLimit} onChange={(e) => setPlanLimit(e.target.value)} className={cn(inputClass, "tabular-nums")} />
            </Field>
          )}
        </div>
        <p className="mt-3 max-w-prose text-sm leading-5 text-ink-3">
          Ele só propõe tarefas novas e novos dias, e nada é gravado sem você confirmar. Passado o limite, {fallback && !status.localBlocked ? "o modelo deste computador assume" : "ele avisa e espera o dia seguinte"}.
          Comandos como “cria uma tarefa” não usam IA.
        </p>
      </Section>

      <div className="space-y-3">
        {error && (
          <p role="alert" className="text-[15px] text-late">
            {error}
          </p>
        )}
        <Button variant="primary" onClick={save} busy={saving} disabled={busy || !hasKey || !model}>
          Testar e salvar
        </Button>
        <p className="max-w-prose text-sm leading-5 text-ink-3">
          Vão para o Google as suas perguntas, o seu perfil, tarefas, compromissos, a anotação do dia e notícias. O que você escreveu em “Sobre você” só vai se for liberado em Perfil. O Jarvis pede para ele não
          guardar as conversas.
        </p>
      </div>
    </div>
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
          hint="Escreve as falas, responde na conversa, separa os e-mails úteis e resume as reuniões. Sem ela, o Jarvis fala com textos prontos."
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
          {provider === "gemini" && <GeminiForm status={status} />}
        </>
      )}
    </div>
  );
}

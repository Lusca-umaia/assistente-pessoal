"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, Loader2Icon, SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { chooseLocalAiAction, forgetGeminiKeyAction, listGeminiModelsAction, saveGeminiAction } from "@/actions/ai";
import { cn } from "@/lib/utils";
import type { GeminiModel } from "@/services/ai/gemini";
import type { AiSettings } from "@/services/integrations/settings";
import { HudButton } from "../_components/jarvis/hud";

export interface AiStatus extends AiSettings {
  localModel: string;
  /** Chave já disponível, mascarada. */
  keyMasked: string | null;
  keySource: "app" | "env" | null;
}

const inputClass =
  "h-10 w-full rounded-sm border border-hud-cyan/20 bg-black px-3 text-sm text-gray-800 outline-none placeholder:text-gray-400 focus:border-hud-cyan/60";

/** Opção de provedor: o nome e o que muda ao escolher. */
function Provider({ checked, onSelect, title, text, disabled }: {
  checked: boolean;
  onSelect: () => void;
  title: string;
  text: string;
  disabled: boolean;
}) {
  return (
    <label
      className={cn(
        "flex flex-1 cursor-pointer gap-3 rounded-sm border p-3.5 transition-colors",
        checked ? "border-hud-cyan/60 bg-hud-cyan/5" : "border-hud-cyan/15 hover:border-hud-cyan/40",
      )}
    >
      <input type="radio" name="provedor-ia" checked={checked} onChange={onSelect} disabled={disabled} className="mt-0.5 size-4 shrink-0 accent-hud-cyan" />
      <span>
        <span className="block text-sm font-semibold text-gray-900">{title}</span>
        <span className="mt-0.5 block text-sm text-gray-600">{text}</span>
      </span>
    </label>
  );
}

function Toggle({ checked, onChange, title, text }: { checked: boolean; onChange: (value: boolean) => void; title: string; text: string }) {
  return (
    <label className="flex cursor-pointer gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-hud-cyan" />
      <span>
        <span className="block text-sm text-gray-800">{title}</span>
        <span className="mt-0.5 block text-xs leading-5 text-gray-500">{text}</span>
      </span>
    </label>
  );
}

/** Chave, modelo e limites do Gemini. */
function GeminiForm({ status, onSaved }: { status: AiStatus; onSaved: () => void }) {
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
      router.refresh();
      onSaved();
    });

  const forget = () =>
    startForget(async () => {
      const result = await forgetGeminiKeyAction();
      if (!result.ok) return setError(result.error);
      toast.success("Chave apagada. O Jarvis voltou a usar o modelo deste computador.");
      router.refresh();
      onSaved();
    });

  const options = models ?? (status.geminiModel ? [{ id: status.geminiModel, label: status.geminiModel, hint: null }] : []);
  const selected = options.find((m) => m.id === model);
  const busy = searching || saving || forgetting;

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <label htmlFor="chave-gemini" className="text-sm text-gray-600">
          Chave da API
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="chave-gemini"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setModels(null);
              setError(null);
            }}
            placeholder={status.keyMasked ? `Usando ${status.keyMasked}` : "Cole a chave"}
            className={cn(inputClass, "min-w-0 flex-1 basis-56 font-mono placeholder:font-sans")}
          />
          <HudButton onClick={search} disabled={busy || !hasKey} className="h-10">
            {searching ? <Loader2Icon className="animate-spin" /> : <SearchIcon />} Buscar modelos
          </HudButton>
        </div>
        <p className="text-xs leading-5 text-gray-500">
          Crie uma no{" "}
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-gray-700 underline underline-offset-2 hover:text-hud-cyan">
            Google AI Studio
          </a>
          . Ela fica guardada só neste computador.
          {status.keySource === "env" && " A atual vem do arquivo .env."}
          {status.keySource === "app" && (
            <>
              {" "}
              <button type="button" onClick={forget} disabled={busy} className="text-hud-red underline underline-offset-2 disabled:opacity-40">
                Apagar a chave
              </button>
            </>
          )}
        </p>
      </div>

      {options.length > 0 && (
        <div className="space-y-2">
          <label htmlFor="modelo-gemini" className="text-sm text-gray-600">
            Modelo
          </label>
          <select id="modelo-gemini" value={model} onChange={(e) => setModel(e.target.value)} className={inputClass}>
            {options.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          {selected?.hint && <p className="text-xs text-gray-500">{selected.hint}</p>}
        </div>
      )}

      <div className="space-y-4">
        <Toggle
          checked={allowPrivate}
          onChange={setAllowPrivate}
          title="Deixar o Gemini ler e-mails e reuniões"
          text="Desligado, e-mails e transcrições continuam no modelo deste computador. No plano grátis do Gemini, o Google pode usar o que recebe para melhorar os produtos, com leitura por pessoas."
        />
        <Toggle
          checked={fallback}
          onChange={setFallback}
          title="Usar o modelo deste computador se o Gemini falhar"
          text="Sem internet ou sem cota, o Jarvis continua funcionando, mais devagar."
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm text-gray-600">Criar e remarcar tarefas por pedido livre</legend>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Quem interpreta os pedidos"
            value={planner}
            onChange={(e) => setPlanner(e.target.value === "local" ? "local" : "gemini")}
            className={cn(inputClass, "w-auto")}
          >
            <option value="gemini">Com o Gemini</option>
            <option value="local">Com o modelo deste computador</option>
          </select>
          {planner === "gemini" && (
            <label className="flex items-center gap-2 text-sm text-gray-600">
              até
              <input
                type="number"
                min={1}
                max={100}
                value={planLimit}
                onChange={(e) => setPlanLimit(e.target.value)}
                className={cn(inputClass, "w-20 tabular-nums")}
              />
              por dia
            </label>
          )}
        </div>
        <p className="text-xs leading-5 text-gray-500">
          Ele só pode propor tarefas novas e mudar o dia das que existem. Nada é gravado sem você confirmar. Passado o limite, o modelo deste
          computador assume. Comandos como “cria uma tarefa” não usam IA.
        </p>
      </fieldset>

      <p className="text-xs leading-5 text-gray-500">
        Com o Gemini, vão para o Google as suas perguntas, o seu perfil, tarefas, compromissos, observações do dia e notícias. O Jarvis
        pede para ele não guardar o histórico das conversas.
      </p>

      {error && (
        <p role="alert" className="text-sm text-hud-red">
          {error}
        </p>
      )}
      <HudButton variant="primary" onClick={save} disabled={busy || !hasKey || !model}>
        {saving ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Testar e usar
      </HudButton>
    </div>
  );
}

/** Escolha da IA: neste computador ou Gemini. */
export function AiSettingsPanel({ status, onClose }: { status: AiStatus; onClose: () => void }) {
  const router = useRouter();
  const [provider, setProvider] = useState(status.provider);
  const [pending, startTransition] = useTransition();

  const chooseLocal = () =>
    startTransition(async () => {
      const result = await chooseLocalAiAction();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("O Jarvis agora usa o modelo deste computador.");
      router.refresh();
      onClose();
    });

  return (
    <div className="space-y-5">
      <fieldset className="flex gap-3 max-sm:flex-col">
        <legend className="sr-only">Qual IA o Jarvis usa</legend>
        <Provider
          checked={provider === "local"}
          onSelect={() => setProvider("local")}
          disabled={pending}
          title="Neste computador"
          text={`${status.localModel}. Privado e sem limite de uso, mas mais lento e com respostas mais simples.`}
        />
        <Provider
          checked={provider === "gemini"}
          onSelect={() => setProvider("gemini")}
          disabled={pending}
          title="Gemini"
          text="Na nuvem do Google. Mais rápido e capaz, com limite de uso e internet."
        />
      </fieldset>

      {provider === "gemini" ? (
        <GeminiForm status={status} onSaved={onClose} />
      ) : (
        status.provider === "gemini" && (
          <HudButton variant="primary" onClick={chooseLocal} disabled={pending}>
            {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Usar este computador
          </HudButton>
        )
      )}
    </div>
  );
}

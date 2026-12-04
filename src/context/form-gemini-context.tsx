"use client";

import { createContext, type ReactNode, useContext, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, type UseFormReturn, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { forgetGeminiKeyAction, listGeminiModelsAction, saveGeminiAction } from "@/actions/ai";
import type { AiSettings } from "@/lib/integrations/settings";
import type { GeminiModel } from "@/services/ai/gemini";
import { type GeminiSettingsData, geminiSettingsSchema, type GeminiSettingsValues } from "@/utils/validations/ai-schema";

/** O que a tela de Inteligência sabe da IA em uso. */
export interface AiStatus extends AiSettings {
  /** A voz avançada está em uso e ocupa a placa de vídeo. */
  localBlocked: boolean;
  localModel: string;
  /** Chave já disponível, mascarada. */
  keyMasked: string | null;
  keySource: "app" | "env" | null;
}

interface FormGeminiContextType {
  form: UseFormReturn<GeminiSettingsValues, unknown, GeminiSettingsData>;
  status: AiStatus;
  /** Modelos que a chave enxerga; null até buscar. */
  models: GeminiModel[] | null;
  /** Erro vindo do servidor (chave recusada, sem cota...). */
  error: string | null;
  hasKey: boolean;
  searching: boolean;
  saving: boolean;
  forgetting: boolean;
  /** A chave mudou: a lista de modelos e o erro deixam de valer. */
  keyChanged: () => void;
  search: () => void;
  submit: (e?: React.BaseSyntheticEvent) => Promise<void>;
  forget: () => void;
}

const FormGeminiContext = createContext<FormGeminiContextType | null>(null);

/** Estado e envio do formulário do Gemini (chave, modelo e permissões). */
export function FormGeminiProvider({ status, children }: { status: AiStatus; children: ReactNode }) {
  const router = useRouter();
  const [models, setModels] = useState<GeminiModel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const [saving, startSave] = useTransition();
  const [forgetting, startForget] = useTransition();

  const form = useForm<GeminiSettingsValues, unknown, GeminiSettingsData>({
    resolver: zodResolver(geminiSettingsSchema),
    defaultValues: {
      key: "",
      model: status.geminiModel ?? "",
      allowPrivate: status.allowPrivate,
      fallback: status.fallback,
      planner: status.planner,
      planLimit: String(status.planLimit),
    },
  });
  const hasKey = useWatch({ control: form.control, name: "key" }).trim() !== "" || status.keyMasked !== null;

  const keyChanged = () => {
    setModels(null);
    setError(null);
  };

  const search = () =>
    startSearch(async () => {
      setError(null);
      const result = await listGeminiModelsAction(form.getValues("key"));
      if (!result.ok) return setError(result.error);
      setModels(result.data);
      if (!result.data.some((m) => m.id === form.getValues("model"))) form.setValue("model", result.data[0]?.id ?? "");
    });

  // O servidor valida com o mesmo schema; os campos vão como estão na tela.
  const save = () =>
    startSave(async () => {
      setError(null);
      const result = await saveGeminiAction(form.getValues());
      if (!result.ok) return setError(result.error);
      toast.success(`O Jarvis agora usa ${result.data}.`);
      form.resetField("key");
      router.refresh();
    });

  const forget = () =>
    startForget(async () => {
      const result = await forgetGeminiKeyAction();
      if (!result.ok) return setError(result.error);
      toast.success("Chave apagada. O Jarvis voltou a usar o modelo deste computador.");
      router.refresh();
    });

  return (
    <FormGeminiContext.Provider
      value={{ form, status, models, error, hasKey, searching, saving, forgetting, keyChanged, search, submit: form.handleSubmit(save), forget }}
    >
      {children}
    </FormGeminiContext.Provider>
  );
}

export function useFormGemini() {
  const context = useContext(FormGeminiContext);
  if (!context) throw new Error("useFormGemini precisa estar dentro de FormGeminiProvider.");
  return context;
}

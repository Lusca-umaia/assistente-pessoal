"use client";

import { createContext, type ReactNode, useContext, useTransition } from "react";
import { useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { addAreaAction } from "@/actions/areas";
import { freeColor } from "@/lib/tasks/areas";
import type { TaskOptions } from "@/lib/tasks/proposal";
import { type NewAreaData, newAreaSchema, type NewAreaValues } from "@/utils/validations/area-schema";

interface FormAreaContextType {
  form: UseFormReturn<NewAreaValues, unknown, NewAreaData>;
  saving: boolean;
  submit: (e?: React.BaseSyntheticEvent) => Promise<void>;
}

const FormAreaContext = createContext<FormAreaContextType | null>(null);

/** Estado e envio do formulário de área nova. A cor sugerida é a primeira que nenhuma área usa. */
export function FormAreaProvider({
  areas,
  initialName,
  onCreated,
  children,
}: {
  areas: TaskOptions["areas"];
  initialName: string;
  onCreated?: (name: string) => void;
  children: ReactNode;
}) {
  const [saving, startSave] = useTransition();
  const form = useForm<NewAreaValues, unknown, NewAreaData>({
    resolver: zodResolver(newAreaSchema),
    defaultValues: { name: initialName, color: freeColor(areas.map((a) => a.color)) },
  });

  const save = (data: NewAreaData) =>
    startSave(async () => {
      const result = await addAreaAction(data);
      if (!result.ok) return void form.setError("name", { message: result.error });
      toast.success(`Área ${result.data} criada.`);
      if (result.warning) toast.warning(result.warning);
      // A cor criada passa a estar em uso: a próxima sugestão é outra.
      form.reset({ name: "", color: freeColor([...areas.map((a) => a.color), data.color]) });
      onCreated?.(result.data);
    });

  return <FormAreaContext.Provider value={{ form, saving, submit: form.handleSubmit(save) }}>{children}</FormAreaContext.Provider>;
}

export function useFormArea() {
  const context = useContext(FormAreaContext);
  if (!context) throw new Error("useFormArea precisa estar dentro de FormAreaProvider.");
  return context;
}

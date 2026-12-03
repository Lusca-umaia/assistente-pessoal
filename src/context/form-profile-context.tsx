"use client";

import { createContext, type ReactNode, useContext, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, type UseFormReturn } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { saveProfileAction } from "@/actions/profile";
import { type ProfileData, type ProfileValues, profileSchema } from "@/utils/validations/profile-schema";

interface FormProfileContextType {
  form: UseFormReturn<ProfileValues, unknown, ProfileData>;
  /** Cadastro: só o essencial, e ao concluir vai para o início. */
  firstAccess: boolean;
  saving: boolean;
  submit: (e?: React.BaseSyntheticEvent) => Promise<void>;
}

const FormProfileContext = createContext<FormProfileContextType | null>(null);

/** Estado e envio do formulário de perfil (cadastro e Ajustes > Perfil). */
export function FormProfileProvider({ initial, firstAccess = false, children }: { initial: ProfileValues; firstAccess?: boolean; children: ReactNode }) {
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const form = useForm<ProfileValues, unknown, ProfileData>({ resolver: zodResolver(profileSchema), defaultValues: initial });

  // O servidor valida com o mesmo schema; os campos vão como estão na tela.
  const save = () =>
    startSave(async () => {
      const result = await saveProfileAction(form.getValues());
      if (!result.ok) {
        for (const [field, message] of Object.entries(result.errors)) form.setError(field as keyof ProfileValues, { message });
        toast.error("Confira os campos marcados.");
        return;
      }
      if (firstAccess) router.push("/");
      else toast.success("Perfil salvo.");
    });

  const submit = form.handleSubmit(save, () => toast.error("Confira os campos marcados."));

  return <FormProfileContext.Provider value={{ form, firstAccess, saving, submit }}>{children}</FormProfileContext.Provider>;
}

export function useFormProfile() {
  const context = useContext(FormProfileContext);
  if (!context) throw new Error("useFormProfile precisa estar dentro de FormProfileProvider.");
  return context;
}

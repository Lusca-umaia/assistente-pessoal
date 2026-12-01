"use client";

import { createContext, useContext, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveProfile } from "@/actions/profile";
import type { ProfileErrors, ProfileValues } from "./types";

interface ProfileFormContextValue {
  values: ProfileValues;
  errors: ProfileErrors;
  isOnboarding: boolean;
  isSaving: boolean;
  setField: <K extends keyof ProfileValues>(field: K, value: ProfileValues[K]) => void;
  submit: () => void;
}

const ProfileFormContext = createContext<ProfileFormContextValue | null>(null);

/** Estado e lógica do formulário de cadastro/perfil. */
export function ProfileFormProvider({
  initialValues,
  isOnboarding,
  children,
}: {
  initialValues: ProfileValues;
  isOnboarding: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [isSaving, startTransition] = useTransition();

  const setField: ProfileFormContextValue["setField"] = (field, value) => {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const submit = () =>
    startTransition(async () => {
      const result = await saveProfile(values);

      if (!result.ok) {
        setErrors(result.errors);
        toast.error("Revise os campos destacados.");
        return;
      }

      toast.success(isOnboarding ? "Cadastro concluído!" : "Perfil atualizado.");
      router.push("/");
    });

  return (
    <ProfileFormContext.Provider value={{ values, errors, isOnboarding, isSaving, setField, submit }}>
      {children}
    </ProfileFormContext.Provider>
  );
}

export function useProfileForm() {
  const context = useContext(ProfileFormContext);
  if (!context) throw new Error("useProfileForm precisa estar dentro de <ProfileFormProvider>.");
  return context;
}

"use client";

import { createContext, type ReactNode, useContext, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, type UseFormReturn, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { connectNotionAction, listNotionDatabasesAction } from "@/actions/notion";
import { type NotionConnectData, notionConnectFormSchema, type NotionConnectValues } from "@/utils/validations/notion-schema";

type Database = { id: string; title: string; url: string };

interface FormNotionContextType {
  form: UseFormReturn<NotionConnectValues, unknown, NotionConnectData>;
  /** Bases que o token enxerga; null até buscar. */
  databases: Database[] | null;
  /** Erro vindo do servidor (token inválido, base sem Status...). */
  error: string | null;
  hasToken: boolean;
  searching: boolean;
  connecting: boolean;
  search: () => void;
  submit: (e?: React.BaseSyntheticEvent) => Promise<void>;
  cancel: () => void;
}

const FormNotionContext = createContext<FormNotionContextType | null>(null);

/** Estado e envio do formulário de conexão com o Notion (token e base). */
export function FormNotionProvider({
  initialDatabase,
  hasSavedToken,
  onDone,
  children,
}: {
  initialDatabase: string;
  hasSavedToken: boolean;
  onDone: () => void;
  children: ReactNode;
}) {
  const router = useRouter();
  const [databases, setDatabases] = useState<Database[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const [connecting, startConnect] = useTransition();

  const form = useForm<NotionConnectValues, unknown, NotionConnectData>({
    resolver: zodResolver(notionConnectFormSchema),
    defaultValues: { token: "", selected: initialDatabase, link: "" },
  });
  const hasToken = useWatch({ control: form.control, name: "token" }).trim() !== "" || hasSavedToken;

  const search = () =>
    startSearch(async () => {
      setError(null);
      const result = await listNotionDatabasesAction(form.getValues("token"));
      if (!result.ok) return setError(result.error);
      setDatabases(result.data);
      if (!result.data.some((d) => d.id === form.getValues("selected"))) form.setValue("selected", result.data[0]?.id ?? "");
    });

  const connect = (data: NotionConnectData) =>
    startConnect(async () => {
      setError(null);
      const result = await connectNotionAction(data);
      if (!result.ok) return setError(result.error);
      toast.success(`Conectado a "${result.data.title}": ${result.data.count} tarefas.`);
      router.refresh();
      onDone();
    });

  return (
    <FormNotionContext.Provider value={{ form, databases, error, hasToken, searching, connecting, search, submit: form.handleSubmit(connect), cancel: onDone }}>
      {children}
    </FormNotionContext.Provider>
  );
}

export function useFormNotion() {
  const context = useContext(FormNotionContext);
  if (!context) throw new Error("useFormNotion precisa estar dentro de FormNotionProvider.");
  return context;
}

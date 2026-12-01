import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { buttonClass } from "@/components/button";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getCurrentUser()) redirect("/");
  const { error } = await searchParams;

  return (
    <div className="my-auto py-16">
      <h1 className="wide text-5xl sm:text-7xl">Jarvis</h1>
      <p className="mt-5 max-w-md text-lg leading-7">O seu dia falado em voz alta: agenda, tarefas, e-mails e o que fazer primeiro.</p>
      {error && (
        <p role="alert" className="mt-6 text-[15px] text-late">
          {error}
        </p>
      )}
      {/* <a> comum: a rota redireciona para o Google. */}
      <a href="/api/auth/google" className={buttonClass("primary", "mt-8 h-11 px-5 text-[15px]")}>
        Entrar com Google
      </a>
      <p className="mt-4 text-sm text-ink-3">Só leitura da Agenda e do Drive. Gmail e Notion você conecta depois, se quiser.</p>
    </div>
  );
}

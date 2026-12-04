import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProfileForm } from "@/components/profile-form";
import { FormProfileProvider } from "@/context/form-profile-context";
import { toProfileValues } from "@/lib/profile";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Primeiro acesso" };

export default async function FirstAccessPage() {
  const user = await requireUser();
  if (user.onboardedAt) redirect("/ajustes/perfil");

  return (
    <div className="mt-12">
      <h1 className="wide text-4xl">Antes de começar</h1>
      <p className="mt-3 mb-12 max-w-prose text-[17px] leading-7">Conte um pouco sobre você. Dá para mudar depois em Ajustes.</p>
      <FormProfileProvider initial={toProfileValues(user)} firstAccess>
        <ProfileForm />
      </FormProfileProvider>
    </div>
  );
}

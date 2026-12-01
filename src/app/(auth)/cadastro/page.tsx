import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/session";
import { ProfileFormProvider } from "@/features/settings/profile/context";
import { ProfileForm } from "@/features/settings/profile/profile-form";
import type { ProfileValues } from "@/features/settings/profile/types";

/** Pré-cadastro no primeiro acesso; depois, edição do perfil. */
export default async function CadastroPage() {
  const user = await requireUser();
  const isOnboarding = !user.onboardedAt;

  const initialValues: ProfileValues = {
    displayName: user.displayName ?? user.name?.split(" ")[0] ?? "",
    nicknames: user.nicknames ?? "",
    role: user.role ?? "",
    team: user.team ?? "",
    area: user.area ?? "",
    projects: user.projects ?? "",
    summaryDetail: user.summaryDetail === "detalhado" ? "detalhado" : "curto",
    workStart: user.workStart,
    workEnd: user.workEnd,
  };

  return (
    <div className="w-full max-w-4xl">
      <div className="mb-6">
        {!isOnboarding && (
          <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
            ← Voltar ao dashboard
          </Link>
        )}
        <h1 className="mt-2 text-2xl font-bold tracking-tight">
          {isOnboarding ? `Bem-vindo${user.name ? `, ${user.name.split(" ")[0]}` : ""}!` : "Meu perfil"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isOnboarding
            ? "Antes de começar, conte um pouco sobre você. Assim os resumos e as tarefas ficam focados no que importa para você."
            : "Mudanças no perfil são aplicadas na próxima atualização das reuniões."}
        </p>
      </div>

      <Card>
        <CardContent className="py-2">
          <ProfileFormProvider initialValues={initialValues} isOnboarding={isOnboarding}>
            <ProfileForm />
          </ProfileFormProvider>
        </CardContent>
      </Card>
    </div>
  );
}

import { Sidebar } from "@/components/sidebar";
import { requireOnboardedUser } from "@/lib/session";

/** Estrutura das páginas logadas: menu lateral + conteúdo sobre o fundo do HUD. */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireOnboardedUser();

  return (
    <div className="flex min-h-screen max-lg:flex-col">
      <Sidebar
        user={{
          name: user.displayName ?? user.name ?? user.email,
          role: user.role,
          picture: user.picture,
        }}
      />
      <main className="hud-backdrop flex min-w-0 flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-[1480px] flex-1 flex-col px-4 py-6 sm:px-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}

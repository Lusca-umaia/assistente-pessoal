import { Sidebar } from "@/components/sidebar";
import { requireOnboardedUser } from "@/lib/session";

/** Estrutura das páginas logadas: menu lateral + conteúdo. */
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
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}

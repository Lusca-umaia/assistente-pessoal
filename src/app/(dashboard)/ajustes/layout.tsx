import { logout } from "@/actions/auth";
import { PageTitle } from "@/components/section";
import { SettingsNav } from "@/app/(dashboard)/ajustes/components/settings-nav";
import { requireOnboardedUser } from "@/lib/session";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  await requireOnboardedUser();
  return (
    <>
      <PageTitle title="Ajustes" />
      <div className="grid gap-x-16 gap-y-8 md:grid-cols-[11rem_minmax(0,1fr)]">
        <div className="min-w-0 md:sticky md:top-24 md:self-start">
          <SettingsNav />
          <form action={logout} className="mt-8 max-md:hidden">
            <button type="submit" className="text-[15px] text-ink-3 underline underline-offset-4 hover:text-ink">
              Sair
            </button>
          </form>
        </div>
        <div className="max-w-3xl min-w-0">{children}</div>
      </div>
      <form action={logout} className="mt-14 border-t pt-5 text-sm text-ink-3 md:hidden">
        <button type="submit" className="underline underline-offset-4">
          Sair
        </button>
      </form>
    </>
  );
}

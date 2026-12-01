import { Nav } from "@/features/shell/nav";
import { requireOnboardedUser } from "@/lib/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireOnboardedUser();
  return (
    <div className="flex min-h-screen flex-col">
      <Nav />
      <main className="mx-auto flex w-full max-w-[1280px] min-w-0 flex-1 flex-col px-5 pt-4 pb-16 sm:px-8">{children}</main>
    </div>
  );
}

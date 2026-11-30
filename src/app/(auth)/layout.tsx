import { LogoMark } from "@/components/logo";

/** Layout centralizado das telas de entrada (login e cadastro). */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="hud-backdrop flex min-h-screen flex-col items-center px-4 py-12 sm:px-6">
      <LogoMark className="mb-8 size-12" />
      {children}
    </div>
  );
}

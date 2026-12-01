import { cn } from "@/lib/utils";

/** Trecho da página: título e conteúdo. A separação é o espaço, não uma caixa. */
export function Section({ title, aside, action, className, children }: {
  title: string;
  /** Complemento discreto, ao lado do título. */
  aside?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={className}>
      <div className="mb-2 flex min-h-9 items-center gap-3">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {aside && <p className="min-w-0 truncate text-sm text-ink-3">{aside}</p>}
        {action && <div className="ml-auto flex items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function PageTitle({ title, children, className }: { title: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-8 flex flex-wrap items-center gap-x-6 gap-y-4", className)}>
      <h1 className="wide text-3xl sm:text-4xl">{title}</h1>
      {children && <div className="ml-auto flex flex-wrap items-center gap-2 max-sm:ml-0">{children}</div>}
    </div>
  );
}

/** Nada para mostrar, e o que fazer a respeito. */
export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="max-w-prose py-2 text-[15px] leading-6 text-ink-3">{children}</p>;
}

import { cn } from "@/lib/utils";

/** Quadrado arredondado em azul do XOR que destaca o ícone de uma seção. */
export function IconTile({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-xl bg-xor-navy/5 text-xor-navy ring-1 ring-xor-navy/10 ring-inset [&_svg]:size-5",
        className,
      )}
    >
      {children}
    </span>
  );
}

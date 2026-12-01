import { cn } from "@/lib/utils";

/** Painel do HUD com rótulo técnico e ação opcional à direita. */
export function HudPanel({
  label,
  code,
  action,
  className,
  bodyClassName,
  children,
}: {
  label: string;
  code?: string;
  action?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("hud-panel flex flex-col", className)}>
      <header className="flex items-center gap-3 border-b border-hud-cyan/10 px-4 py-2.5">
        <span className="size-1.5 rotate-45 bg-hud-cyan shadow-[0_0_8px_var(--color-hud-cyan)]" aria-hidden />
        <h2 className="hud-label">{label}</h2>
        {code && <span className="font-mono text-[10px] text-hud-cyan/35">{code}</span>}
        <div className="ml-auto flex items-center gap-2">{action}</div>
      </header>
      <div className={cn("flex-1 p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Número grande com fonte de painel. */
export function Stat({ value, label, tone = "cyan" }: { value: React.ReactNode; label: string; tone?: "cyan" | "gold" | "red" }) {
  return (
    <div>
      <p
        className={cn(
          "font-display text-2xl font-semibold tabular-nums",
          tone === "cyan" && "text-hud-cyan",
          tone === "gold" && "text-hud-gold",
          tone === "red" && "text-hud-red",
        )}
      >
        {value}
      </p>
      <p className="text-[11px] tracking-wide text-gray-500 uppercase">{label}</p>
    </div>
  );
}

/** Botão no estilo do HUD. */
export function HudButton({
  variant = "ghost",
  className,
  ...props
}: React.ComponentProps<"button"> & { variant?: "primary" | "ghost" | "danger" }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-sm border px-3.5 font-display text-xs font-semibold tracking-[0.14em] uppercase transition-all outline-none focus-visible:ring-2 focus-visible:ring-hud-cyan/60 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
        variant === "primary" &&
          "border-hud-cyan/60 bg-hud-cyan/10 text-hud-cyan shadow-[0_0_18px_-6px_var(--color-hud-cyan)] hover:bg-hud-cyan/20 hover:shadow-[0_0_24px_-4px_var(--color-hud-cyan)]",
        variant === "ghost" && "border-hud-cyan/15 text-gray-600 hover:border-hud-cyan/40 hover:text-hud-cyan",
        variant === "danger" && "border-hud-red/40 text-hud-red hover:bg-hud-red/10",
        className,
      )}
      {...props}
    />
  );
}

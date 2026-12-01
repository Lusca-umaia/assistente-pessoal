import { Loader2Icon } from "lucide-react";
import { cn } from "@/lib/utils";

const VARIANTS = {
  primary: "bg-ink text-black hover:bg-arc",
  quiet: "border border-line text-ink-2 hover:border-ink-3 hover:text-ink",
  danger: "border border-late/50 text-late hover:bg-late hover:text-black",
};

type ButtonVariant = keyof typeof VARIANTS;

export const buttonClass = (variant: ButtonVariant = "quiet", className?: string) =>
  cn(
    "inline-flex h-9 shrink-0 items-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
    VARIANTS[variant],
    className,
  );

interface Props extends React.ComponentProps<"button"> {
  variant?: ButtonVariant;
  /** Troca o ícone por um indicador e trava o clique. */
  busy?: boolean;
  icon?: React.ReactNode;
}

export function Button({ variant, busy = false, icon, className, children, disabled, ...props }: Props) {
  return (
    <button type="button" className={buttonClass(variant, className)} disabled={disabled || busy} {...props}>
      {busy ? <Loader2Icon className="animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

/** Ação só com ícone: o rótulo vira nome acessível e dica. */
export function IconButton({ label, className, ...props }: React.ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-md text-ink-3 transition-colors hover:text-ink disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-[18px]",
        className,
      )}
      {...props}
    />
  );
}

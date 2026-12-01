import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Caixa redonda de concluir. */
export function CheckButton({ done, title, className, ...props }: React.ComponentProps<"button"> & { done: boolean; title: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={`${done ? "Reabrir" : "Concluir"} "${title}"`}
      title={done ? "Reabrir" : "Concluir"}
      className={cn(
        "relative mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors after:absolute after:-inset-2 disabled:opacity-40",
        done ? "border-ink-3 bg-ink-3 text-black" : "border-ink-3 hover:border-arc",
        className,
      )}
      {...props}
    >
      {done && <CheckIcon className="size-3.5" strokeWidth={3} />}
    </button>
  );
}

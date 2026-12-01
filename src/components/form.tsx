import { cn } from "@/lib/utils";

export const inputClass =
  "h-10 w-full min-w-0 rounded-md border border-line bg-raise px-3 text-sm text-ink [color-scheme:dark] placeholder:text-ink-3 hover:border-ink-3 focus:border-arc focus:outline-none disabled:opacity-50 aria-invalid:border-late";

/** Rótulo, campo e o que houver para dizer embaixo. */
export function Field({ label, hint, error, className, children }: {
  label: string;
  hint?: React.ReactNode;
  error?: string | null;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="mb-1.5 block text-sm text-ink-2">{label}</span>
      {children}
      {error ? <span className="mt-1.5 block text-sm text-late">{error}</span> : hint && <span className="mt-1.5 block text-sm text-ink-3">{hint}</span>}
    </label>
  );
}

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn(inputClass, className)} {...props} />;
}

export function Toggle({ label, hint, checked, onChange, disabled }: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex items-start gap-3", disabled && "opacity-50")}>
      <span className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full border border-line bg-raise transition-colors has-checked:border-arc has-checked:bg-arc has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-arc">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 opacity-0"
        />
        <span className="absolute top-[3px] left-[3px] size-3 rounded-full bg-ink-3 transition-transform peer-checked:translate-x-4 peer-checked:bg-black" />
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] text-ink">{label}</span>
        {hint && <span className="mt-0.5 block max-w-prose text-sm leading-5 text-ink-3">{hint}</span>}
      </span>
    </label>
  );
}

/** Escolha entre poucas opções, com o que muda em cada uma. */
export function Choice<T extends string>({ name, legend, value, options, onChange, disabled }: {
  name: string;
  legend: string;
  value: T;
  options: { value: T; title: string; text?: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="space-y-3">
      <legend className="mb-3 text-sm text-ink-2">{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="flex items-start gap-3">
          <input
            type="radio"
            name={name}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            className="mt-1 size-4 shrink-0 accent-arc"
          />
          <span className="min-w-0">
            <span className={cn("block text-[15px]", value === o.value ? "text-ink" : "text-ink-2")}>{o.title}</span>
            {o.text && <span className="mt-0.5 block max-w-prose text-sm leading-5 text-ink-3">{o.text}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

"use client";

import * as RadixSelect from "@radix-ui/react-select";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { cn } from "@/utils/cn";

/** O Radix não aceita "" como valor de item; o "nenhum" vira isso por dentro. */
const NONE = "__none__";

export interface SelectOption {
  value: string;
  label: React.ReactNode;
  disabled?: boolean;
}

const triggers = {
  field:
    "h-10 w-full rounded-md border border-line bg-raise px-3 hover:border-ink-3 focus-visible:border-arc aria-invalid:border-late data-[state=open]:border-arc",
  bare: "h-8 w-full rounded-sm hover:text-arc focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-arc",
};

/**
 * Lista de opções (Radix Select). O valor "" representa "nenhum" e pode ter
 * uma opção própria, como "Sem área".
 */
export function Select({
  value,
  onChange,
  options,
  placeholder = "Selecione",
  variant = "field",
  disabled,
  className,
  id,
  name,
  onBlur,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  variant?: keyof typeof triggers;
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
  onBlur?: () => void;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}) {
  const toRadix = (v: string) => (v === "" ? NONE : v);
  const hasNone = options.some((o) => o.value === "");

  return (
    <RadixSelect.Root
      value={value === "" && !hasNone ? undefined : toRadix(value)}
      onValueChange={(v) => onChange(v === NONE ? "" : v)}
      disabled={disabled}
      name={name}
    >
      <RadixSelect.Trigger
        id={id}
        onBlur={onBlur}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid || undefined}
        className={cn(
          "group inline-flex min-w-0 cursor-pointer items-center justify-between gap-2 text-left text-sm text-ink outline-none disabled:cursor-default disabled:opacity-50 data-[placeholder]:text-ink-3",
          triggers[variant],
          className,
        )}
      >
        <span className="truncate">
          <RadixSelect.Value placeholder={placeholder} />
        </span>
        <RadixSelect.Icon asChild>
          <ChevronDownIcon className="size-4 shrink-0 text-ink-3 transition-transform group-data-[state=open]:rotate-180" />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>

      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          sideOffset={6}
          className="z-50 max-h-[min(20rem,var(--radix-select-content-available-height))] min-w-[max(10rem,var(--radix-select-trigger-width))] overflow-hidden rounded-md border border-line bg-raise shadow-xl shadow-black/60"
        >
          <RadixSelect.Viewport className="p-1">
            {options.map((o) => (
              <RadixSelect.Item
                key={o.value}
                value={toRadix(o.value)}
                disabled={o.disabled}
                className="relative flex h-9 cursor-pointer items-center rounded-sm pr-3 pl-8 text-sm text-ink-2 outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-line data-[highlighted]:text-ink data-[state=checked]:text-ink"
              >
                <RadixSelect.ItemIndicator className="absolute left-2.5 inline-flex">
                  <CheckIcon className="size-3.5 text-arc" />
                </RadixSelect.ItemIndicator>
                <RadixSelect.ItemText>{o.label}</RadixSelect.ItemText>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}

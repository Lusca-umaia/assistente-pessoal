/** Estado vazio com borda tracejada (padrão do XOR). */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-gray-200 bg-white/[0.02] px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-xor-navy/5 text-xor-navy [&_svg]:size-6">
        {icon}
      </span>
      <div className="space-y-1">
        <p className="font-semibold text-gray-900">{title}</p>
        {description && <p className="max-w-md text-sm text-gray-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

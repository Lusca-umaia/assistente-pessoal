import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "./icon-tile";

/** Cabeçalho de card com ícone em destaque (padrão do XOR). */
export function CardHeading({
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
    <CardHeader className="flex items-center gap-3">
      <IconTile>{icon}</IconTile>
      <div className="min-w-0 flex-1 space-y-0.5">
        <CardTitle className="text-base font-semibold text-gray-900">{title}</CardTitle>
        {description && <CardDescription className="first-letter:uppercase">{description}</CardDescription>}
      </div>
      {action}
    </CardHeader>
  );
}

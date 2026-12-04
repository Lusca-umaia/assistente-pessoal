/** Cores das opções do Notion, ajustadas para fundo preto. */
const NOTION_COLORS: Record<string, string> = {
  default: "#8a9499",
  gray: "#8a9499",
  brown: "#c79a76",
  orange: "#ff9d57",
  yellow: "#f2cc52",
  green: "#5fd39a",
  blue: "#62b8f5",
  purple: "#b39af2",
  pink: "#f07fc0",
  red: "#ff6b76",
};

export const areaColor = (color: string | null | undefined) => NOTION_COLORS[color ?? "default"] ?? NOTION_COLORS.default;

export function AreaDot({ color }: { color: string | null | undefined }) {
  return <span aria-hidden className="inline-block size-2 shrink-0 rounded-full" style={{ background: areaColor(color) }} />;
}

export function Area({ name, color }: { name: string; color: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <AreaDot color={color} />
      {name}
    </span>
  );
}

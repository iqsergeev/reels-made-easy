import { cn } from "@/lib/utils";
import type { ProductionKind } from "./ProductionKindsGrid";

/**
 * «Что создаём?»: один рисунок прямо на карточке в обеих темах и на всех экранах.
 * Тонкая линия 1.5px, скруглённые концы. На широком экране пиктограмма компактнее.
 */
function LineArtScene({ kind }: { kind: ProductionKind }) {
  const stroke = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (kind === "teleprompter")
    return (
      <g {...stroke}>
        <rect x="34" y="12" width="52" height="48" rx="6" />
        <path d="M46 23h28M46 43h28M46 50h14M49 68h22M60 60v8" opacity=".6" />
        <path d="M46 33h28M23 27l6 6-6 6M97 27l-6 6 6 6" />
      </g>
    );
  if (kind === "expert")
    return (
      <g {...stroke}>
        <rect x="40" y="8" width="40" height="64" rx="8" />
        <path d="M55 12h10" />
        <circle cx="60" cy="34" r="7" />
        <path d="M48 56c0-6.5 5.4-10.5 12-10.5S72 49.5 72 56" />
        <rect x="46" y="61" width="28" height="5" rx="2.5" />
        <path d="M28 22v10M23 27h10M92 46v8M88 50h8" opacity=".6" />
      </g>
    );
  if (kind === "backing")
    return (
      <g {...stroke}>
        <rect x="42" y="6" width="36" height="68" rx="7" />
        <rect x="48" y="13" width="24" height="7" rx="2" />
        <rect x="48" y="23" width="17" height="5" rx="2" />
        <circle cx="60" cy="50" r="8" />
        <path d="M49 66c0-5.5 5-9 11-9s11 3.5 11 9" />
        <path d="M18 30h14M18 38h10M88 42h14M92 50h10" opacity=".6" />
      </g>
    );
  if (kind === "images")
    return (
      <g {...stroke}>
        <rect x="30" y="14" width="48" height="52" rx="6" transform="rotate(-8 54 40)" opacity=".55" />
        <rect x="44" y="12" width="48" height="56" rx="6" />
        <circle cx="78" cy="26" r="4" />
        <path d="m48 60 13-15 9 9 6-6 12 12" />
        <path d="M52 20h16" opacity=".6" />
      </g>
    );
  if (kind === "neural")
    return (
      <g {...stroke}>
        <rect x="36" y="10" width="48" height="60" rx="8" />
        <path d="M60 24c1.2 7.6 4.4 10.8 12 12-7.6 1.2-10.8 4.4-12 12-1.2-7.6-4.4-10.8-12-12 7.6-1.2 10.8-4.4 12-12Z" />
        <path d="M72 50c.5 3 1.8 4.3 4.8 4.8-3 .5-4.3 1.8-4.8 4.8-.5-3-1.8-4.3-4.8-4.8 3-.5 4.3-1.8 4.8-4.8Z" />
        <path d="M22 20v8M18 24h8M96 52v8M92 56h8" opacity=".6" />
      </g>
    );
  return (
    <g {...stroke}>
      <rect x="22" y="22" width="22" height="36" rx="4" opacity=".5" />
      <rect x="76" y="22" width="22" height="36" rx="4" opacity=".5" />
      <rect x="44" y="12" width="32" height="56" rx="5" />
      <path d="M51 24h18M51 31h12" />
      <circle cx="57" cy="60" r="1.4" />
      <circle cx="63" cy="60" r="1.4" opacity=".5" />
    </g>
  );
}

export function ProductionKindLineArt({ kind, className }: { kind: ProductionKind; className?: string }) {
  return (
    <span
      data-lineart-kind={kind}
      aria-hidden="true"
      className={cn(
        "relative flex h-[72px] w-full shrink-0 items-center justify-center overflow-hidden lg:h-16",
        className,
      )}
    >
      {/* Оставляем место справа под «Скоро», только если значок и метка пересеклись бы. */}
      <svg
        viewBox="0 0 120 80"
        width="120"
        height="80"
        className="h-[80px] w-[120px] group-data-[locked=true]:relative group-data-[locked=true]:left-[clamp(-22px,50%_-_84px,0px)] lg:h-16 lg:w-24"
      >
        <LineArtScene kind={kind} />
      </svg>
    </span>
  );
}

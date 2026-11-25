import { Compass } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";

/** Ниша в шапке кабинета: открывает «Профиль» на разделе «Ниша». */
export function NicheHeaderButton({
  label,
  onOpen,
  variant = "header",
}: {
  label: string;
  onOpen: () => void;
  /** sidebar - строка внизу боковой панели кабинета (1.62). */
  variant?: "header" | "sidebar";
}) {
  const t = useT();
  if (variant === "sidebar")
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={t.page.nicheHeaderOpen(label)}
        className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-xl px-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Compass className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">{t.page.nicheHeader(label)}</span>
      </button>
    );
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t.page.nicheHeaderOpen(label)}
      className="hidden cursor-pointer rounded-sm text-[13px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inline"
    >
      {t.page.nicheHeader(label)}
    </button>
  );
}

import { useT } from "@/lib/cabinet-i18n";

/** Ниша в шапке кабинета: открывает «Профиль» на разделе «Ниша». */
export function NicheHeaderButton({ label, onOpen }: { label: string; onOpen: () => void }) {
  const t = useT();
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

import { Loader2 } from "lucide-react";

/** Пока грузится чанк раздела кабинета: спокойный индикатор на месте раздела, без сдвига ширины. */
export function SectionLoading() {
  return (
    <div
      className="flex min-h-[40vh] w-full items-center justify-center"
      data-testid="section-loading"
      aria-busy="true"
    >
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
    </div>
  );
}

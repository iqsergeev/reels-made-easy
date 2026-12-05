import { useT } from "@/lib/cabinet-i18n";
import type { Brief } from "@/lib/cabinet-content";
import { NicheCard } from "./NicheCard";

/**
 * Раздел «Направление» (?section=direction): текущее направление и то же окно
 * DirectionDialog, что в «Цехе» и раньше в «Режимах».
 */
export function DirectionSection({
  brief,
  onChange,
}: {
  brief: Brief;
  onChange: (patch: Partial<Brief>) => void;
}) {
  const t = useT();
  return (
    <div data-testid="direction-section" className="mx-auto w-full max-w-[760px]">
      <h1 className="text-[32px] leading-tight">{t.nav.direction}</h1>
      <div className="mt-6 [&>section]:mb-0 [&>section]:max-w-none">
        <NicheCard brief={brief} onChange={onChange} hideTitle />
      </div>
    </div>
  );
}

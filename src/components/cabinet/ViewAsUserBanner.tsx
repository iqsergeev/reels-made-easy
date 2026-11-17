import { Eye } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import type { ViewAsMode } from "@/lib/user-features";

/**
 * Плашка режима «Смотреть как пользователь» (только у админа, только в браузере):
 * данные и права не меняются, кабинет просто выглядит как у обычного пользователя.
 */
export function ViewAsUserBanner({
  mode,
  onMode,
}: {
  mode: Exclude<ViewAsMode, "off">;
  onMode: (mode: ViewAsMode) => void;
}) {
  const t = useT();
  return (
    <div
      role="region"
      aria-label={t.ownerTest.viewAsBanner}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-dashed border-peach bg-accent px-6 py-2 text-[13px]"
    >
      <span className="flex items-center gap-1.5 font-semibold">
        <Eye className="size-4 shrink-0" aria-hidden="true" />
        {t.ownerTest.viewAsBanner} -{" "}
        <button type="button" className="font-semibold text-brand underline underline-offset-2" onClick={() => onMode("off")}>
          {t.ownerTest.viewAsExit}
        </button>
      </span>
      <button
        type="button"
        aria-pressed={mode === "user-nosub"}
        className="rounded-full border border-border bg-card px-2.5 py-1 text-[12px] font-semibold sm:ml-auto"
        onClick={() => onMode(mode === "user-nosub" ? "user" : "user-nosub")}
      >
        {mode === "user-nosub" ? t.ownerTest.viewAsNoSubOn : t.ownerTest.viewAsNoSubOff}
      </button>
    </div>
  );
}

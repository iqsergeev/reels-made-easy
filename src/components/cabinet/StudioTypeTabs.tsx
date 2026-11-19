import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { STUDIO_KINDS, type StudioKind } from "@/lib/studio-kind";

/**
 * Переключатель типа роликов в «Студии»: из галереи → охватные → экспертные → нарезка видео с YouTube.
 * На телефоне две колонки (2×2), с sm - в ряд.
 * Порядок показывает путь роста. Под вкладками — описание выбранного типа.
 */
export function StudioTypeTabs({
  value,
  onChange,
  reachSoon = false,
}: {
  value: StudioKind;
  onChange: (kind: StudioKind) => void;
  /** «Охватные ролики» закрыты (нет доступа): на вкладке метка «Скоро». */
  reachSoon?: boolean;
}) {
  const t = useT();
  const lead =
    value === "reach"
      ? reachSoon
        ? ""
        : t.studio.reachLead
      : value === "regular"
        ? t.studio.regularLead
        : value === "cuts"
          ? t.studio.cutsLead
          : t.studio.expertLead;

  return (
    <div className="mb-6 max-w-[820px]">
      <div
        role="tablist"
        aria-label={t.studio.aria}
        className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-card p-1 sm:grid-cols-4"
      >
        {STUDIO_KINDS.map((kind) => {
          const active = value === kind;
          return (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(kind)}
              className={cn(
                "flex min-h-[58px] flex-col items-center justify-center rounded-md px-1 py-2 text-center text-[12px] font-semibold leading-tight transition-colors sm:min-h-[52px] sm:text-[14px]",
                active
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span>{t.studio[kind]}</span>
              {(kind === "expert" || (kind === "reach" && reachSoon)) && (
                <span className="mt-1 inline-flex min-h-5 items-center rounded-full bg-peach px-1.5 text-[10px] font-bold text-peach-foreground">
                  {t.studio.soon}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {lead && <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{lead}</p>}
    </div>
  );
}

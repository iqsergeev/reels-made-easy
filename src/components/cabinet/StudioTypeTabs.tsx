import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { STUDIO_KINDS, visibleStudioKinds, type StudioKind } from "@/lib/studio-kind";

const TAB_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-2 sm:grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
};

/**
 * Переключатель типа роликов в «Студии»: из галереи → охватные → экспертные → нарезка видео с YouTube.
 * На телефоне две колонки (2×2), с sm - в ряд.
 * Порядок показывает путь роста. Под вкладками — описание выбранного типа.
 */
export function StudioTypeTabs({
  value,
  onChange,
  reachSoon = false,
  hideLead = false,
  visibleKinds = visibleStudioKinds(false),
}: {
  value: StudioKind;
  onChange: (kind: StudioKind) => void;
  /** «Охватные ролики» закрыты (нет доступа): на вкладке метка «Скоро». */
  reachSoon?: boolean;
  /** Какие вкладки показать. По умолчанию только открытые флаги; кабинет передаёт свой список. */
  visibleKinds?: readonly StudioKind[];
  /** Скрыть пояснение под вкладками (в «Цехе» шаги говорят сами за себя). */
  hideLead?: boolean;
}) {
  const t = useT();
  const kinds = visibleKinds.length ? visibleKinds : STUDIO_KINDS;
  const cols = TAB_COLS[kinds.length] ?? "grid-cols-2 sm:grid-cols-4";
  const lead = hideLead
    ? ""
    : value === "reach"
      ? reachSoon
        ? ""
        : t.studio.reachLead
      : value === "regular"
        ? t.studio.regularLead
        : value === "cuts"
          ? t.studio.cutsLead
          : t.studio.expertLead;

  const showTabs = kinds.length > 1;

  return (
    <div className="mb-6 max-w-[820px]">
      {showTabs && (
      <div
        role="tablist"
        aria-label={t.studio.aria}
        className={cn("grid gap-1 rounded-lg border border-border bg-card p-1", cols)}
      >
        {kinds.map((kind) => {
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
      )}
      {lead && <p className={showTabs ? "mt-3 text-sm leading-relaxed text-muted-foreground" : "text-sm leading-relaxed text-muted-foreground"}>{lead}</p>}
    </div>
  );
}

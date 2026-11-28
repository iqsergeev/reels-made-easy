import { useEffect } from "react";
import { ArrowLeft, ChevronRight, History } from "lucide-react";
import { Lead } from "./ChoiceChip";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { CHANGELOG, CURRENT_VERSION, formatChangelogDate } from "@/lib/changelog";

const card = "mt-4 max-w-[720px] rounded-lg border border-border bg-card p-4 sm:p-5";

/** Строка текущей версии в «Аккаунте»: открывает историю обновлений. */
export function VersionRow({ onOpen }: { onOpen: () => void }) {
  const { lang } = useLang();
  const t = useT();
  const date = formatChangelogDate(CURRENT_VERSION.date, lang);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t.changelog.openLabel(CURRENT_VERSION.version, date)}
      className={`flex w-full cursor-pointer items-center gap-3 text-left transition-colors hover:border-input ${card}`}
    >
      <History className="size-5 shrink-0 text-brand" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold" data-testid="settings-version-text">
          {t.changelog.version(CURRENT_VERSION.version)}
        </span>
        <span className="block text-sm text-muted-foreground">{date}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

/** «История обновлений»: список релизов, новые сверху. */
export function ChangelogPage({ onBack }: { onBack: () => void }) {
  const { lang } = useLang();
  const t = useT();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t.changelog.back}
      </button>
      <h1 className="text-[32px] leading-tight">{t.changelog.history}</h1>
      <Lead>{t.changelog.lead}</Lead>
      <div className="mt-4 max-w-[720px] divide-y divide-border rounded-lg border border-border bg-card px-4 sm:px-5">
        {CHANGELOG.map((entry) => (
          <article key={entry.version} className="py-5">
            <h2 className="text-[17px] leading-tight">{t.changelog.version(entry.version)}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatChangelogDate(entry.date, lang)}
            </p>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-foreground">
              {entry.bullets[lang].map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </>
  );
}

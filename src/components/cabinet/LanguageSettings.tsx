import { useEffect } from "react";
import { useLang, type Lang } from "@/lib/i18n";
import { saveLocale, savedLocale } from "@/lib/auth";
import { useT } from "@/lib/cabinet-i18n";
import { ChoiceChip } from "./ChoiceChip";

/**
 * Подтягивает язык из аккаунта (user_metadata.locale) после входа: так выбор
 * едет за человеком на другие устройства. localStorage LangProvider уже применил
 * сразу при загрузке, здесь — только поправка, если в аккаунте сохранён другой.
 */
export function CabinetLangSync() {
  const { lang, setLang } = useLang();
  useEffect(() => {
    let alive = true;
    void savedLocale().then((saved) => {
      if (alive && saved && saved !== lang) setLang(saved);
    });
    return () => {
      alive = false;
    };
    // Только при входе в кабинет: дальше язык меняет сам человек.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

const OPTIONS: Lang[] = ["ru", "en"];

/** Блок «Язык / Language» в настройках: сразу применяет и сохраняет в аккаунте. */
export function LanguageSettings() {
  const { lang, setLang } = useLang();
  const t = useT();
  return (
    <>
      <h2 className="mt-7 text-[17px]">{t.settings.language}</h2>
      <div className="mt-4 max-w-[720px] rounded-lg border border-border bg-card p-4 sm:p-5">
        <div className="flex gap-2" role="group" aria-label={t.settings.language}>
          {OPTIONS.map((id) => (
            <ChoiceChip
              key={id}
              active={lang === id}
              lang={id}
              onClick={() => {
                if (id === lang) return;
                setLang(id);
                void saveLocale(id);
              }}
              className="h-12 flex-1 text-center sm:flex-none sm:px-6"
            >
              {id === "ru" ? t.settings.russian : t.settings.english}
            </ChoiceChip>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{t.settings.languageNote}</p>
      </div>
    </>
  );
}

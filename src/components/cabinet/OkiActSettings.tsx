import { useEffect, useState } from "react";
import { useT } from "@/lib/cabinet-i18n";
import { getOkiActWithoutAsking, setOkiActWithoutAsking } from "@/lib/oki-act.functions";
import { settingsAnchor } from "@/lib/profile-sections";

/** Переключатель «Делать без спроса» в настройках аккаунта. По умолчанию выключен. */
export function OkiActSettings() {
  const t = useT();
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void getOkiActWithoutAsking()
      .then((res) => {
        if (alive) {
          setEnabled(Boolean(res.enabled));
          setReady(true);
        }
      })
      .catch(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function onChange(next: boolean) {
    const prev = enabled;
    setEnabled(next);
    setError(null);
    const res = await setOkiActWithoutAsking({ data: { enabled: next } });
    if (!res.ok) {
      setEnabled(prev);
      setError(res.error);
    }
  }

  return (
    <section id={settingsAnchor("oki")} className="scroll-mt-20" aria-label={t.settings.okiTitle}>
      <h2 className="mt-7 text-[17px]">{t.settings.okiTitle}</h2>
      <div className="mt-4 max-w-[720px] rounded-lg border border-border bg-card p-4 sm:p-5">
        <label className="flex min-h-10 cursor-pointer items-center gap-3 text-[15px] text-foreground">
          <input
            type="checkbox"
            data-testid="oki-act-without-asking"
            checked={enabled}
            disabled={!ready}
            onChange={(e) => void onChange(e.target.checked)}
            className="size-4 shrink-0 accent-foreground"
          />
          <span className="min-w-0 leading-snug">{t.settings.okiActWithoutAsking}</span>
        </label>
        <p className="mt-3 text-sm text-muted-foreground">{t.settings.okiActWithoutAskingNote}</p>
        {error && (
          <p className="mt-2 text-sm text-foreground" data-testid="oki-act-setting-error">
            {error}
          </p>
        )}
      </div>
      {/* 1.479: блок «Что OKI помнит обо мне» скрыт из настроек. Данные памяти и код (OkiMemoryBlock) остаются. */}
    </section>
  );
}

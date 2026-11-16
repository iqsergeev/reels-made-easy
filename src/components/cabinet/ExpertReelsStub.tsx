import { useT } from "@/lib/cabinet-i18n";

/**
 * Заглушка вкладки «Экспертные ролики»: говорящая голова, без интеграций и ключей.
 * Голос и аватар (ElevenLabs + HeyGen) появятся отдельной задачей.
 */
export function ExpertReelsStub() {
  const t = useT();
  return (
    <section aria-label={t.studio.expert} className="max-w-[760px]">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[22px] leading-tight">{t.studio.expertTitle}</h2>
        <span className="inline-flex min-h-7 items-center rounded-full bg-peach px-2.5 text-[11px] font-bold text-peach-foreground">
          {t.studio.soon}
        </span>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t.studio.expertBody}</p>
    </section>
  );
}

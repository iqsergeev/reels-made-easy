import { useEffect, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { getAuthorUnpackBrief } from "@/lib/author-unpack.functions";
import { Button, cabinetStickyBarClass } from "@/components/ui/button";
import { NicheFields, useNicheCard } from "./NicheForm";
import { useLang } from "@/lib/i18n";
import type { DirectionCard } from "@/lib/direction-card";

const RU = {
  unpack: "Заполнить базу знаний о тебе",
  unpackHint: "Ответь на несколько вопросов о себе и своём деле - я сам заполню нишу ниже.",
};
const EN: typeof RU = {
  unpack: "Unpack",
  unpackHint: "Answer a few questions about you and your business - I'll fill in your niche below.",
};

/**
 * Страница «Ниша» (?section=niche, старый адрес ?section=direction тоже работает): без окна,
 * сразу поля свободного профиля. Вверху кнопка «Распаковать» - только пока распаковка не завершена;
 * она ведёт в анкету распаковки, а после завершения ответы сами ложатся в эти поля.
 */
export function NicheSection({
  unpackPending,
  onUnpack,
  onSaved,
}: {
  /** Распаковка не завершена: показываем «Распаковать». */
  unpackPending: boolean;
  onUnpack: () => void;
  onSaved?: (card: DirectionCard) => void;
}) {
  const { lang } = useLang();
  const t = lang === "en" ? EN : RU;
  const { s, form, identityAvailable, loadFailed, saving, patch, patchUnpack, retry, submit } = useNicheCard(true, onSaved);
  // Профиль автора уже подтверждён в «Распаковке» с OKI (1.236) - кнопку не показываем, поля уже заполнены.
  const [authorDone, setAuthorDone] = useState(false);
  useEffect(() => {
    if (!unpackPending) return;
    let alive = true;
    void Promise.resolve()
      .then(() => getAuthorUnpackBrief())
      .then((r) => {
        if (alive && r && r.show === false && r.started) setAuthorDone(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [unpackPending]);

  return (
    <div data-testid="niche-section" className="mx-auto w-full min-w-0 max-w-[760px]">
      {unpackPending && !authorDone && (
        <div className="mb-5 flex min-w-0 flex-col gap-2" data-testid="niche-unpack">
          <Button
            variant="hero"
            size="xl"
            className="h-14 min-h-14 w-full min-w-0 text-base"
            data-testid="niche-unpack-button"
            onClick={onUnpack}
          >
            <Sparkles aria-hidden="true" />
            {t.unpack}
          </Button>
          <p className="text-sm text-muted-foreground">{t.unpackHint}</p>
        </div>
      )}
      <h1 className="text-[32px] leading-tight">{s.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{s.lead}</p>

      <div className="mt-6 min-w-0">
        {!form && !loadFailed && (
          <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            {s.loading}
          </div>
        )}
        {loadFailed && (
          <div className="py-8" role="alert">
            <p className="text-sm">{s.loadError}</p>
            <Button variant="outline" size="lg" className="mt-3 h-12" onClick={retry}>
              {s.retry}
            </Button>
          </div>
        )}
        {form && (
          <>
            <NicheFields
              s={s}
              form={form}
              patch={patch}
              patchUnpack={patchUnpack}
              identityAvailable={identityAvailable}
              layout="page"
            />
            <div className={cabinetStickyBarClass}>
              <Button
                variant="hero"
                size="xl"
                className="h-14 w-full text-base"
                disabled={saving}
                data-testid="niche-save"
                onClick={() => void submit()}
              >
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                {s.save}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { listGeneratedContent } from "@/lib/content.functions";

const KEY = "xreels-first-result-offer";

function readState(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function writeState(v: string) {
  try {
    window.localStorage.setItem(KEY, v);
  } catch {
    // без хранилища покажем только в этой вкладке
  }
}

/**
 * Мягкое предложение выбрать подписку после первого готового ролика.
 * Не перекрывает результат, закрывается крестиком и больше не появляется.
 */
export function FirstResultOffer({
  enabled,
  onPickSubscription,
}: {
  /** Показывать только тем, у кого нет активной подписки. */
  enabled: boolean;
  onPickSubscription: () => void;
}) {
  const { lang } = useLang();
  const en = lang === "en";
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const state = readState();
    if (state === "dismissed" || state === "done") return;
    if (state === "pending") setVisible(true);
    let alive = true;
    let baseline: Set<string> | null = null;
    const check = () => {
      listGeneratedContent()
        .then((res) => {
          if (!alive || !res.ok) return;
          const ready = res.items.filter((it) => it.status === "ready" && (it.kind === "video" || it.kind === "avatar"));
          if (readState() === "pending") {
            setVisible(true);
            return;
          }
          if (baseline === null) {
            // Первый заход: если ролики уже были, первый результат давно получен - предложение не показываем.
            baseline = new Set(ready.map((it) => it.id));
            if (ready.length > 0) writeState("done");
            return;
          }
          if (ready.some((it) => !baseline!.has(it.id))) {
            writeState("pending");
            setVisible(true);
          }
        })
        .catch(() => {});
    };
    check();
    const timer = window.setInterval(check, 8000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [enabled]);

  if (!enabled || !visible) return null;
  const close = () => {
    writeState("dismissed");
    setVisible(false);
  };
  return (
    <div
      data-testid="first-result-offer"
      role="status"
      className="pointer-events-auto fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-3 z-[60] w-[min(calc(100vw-1.5rem),340px)] rounded-2xl border border-border bg-card p-4 text-foreground shadow-xl lg:bottom-5 lg:right-5"
    >
      <button
        type="button"
        onClick={close}
        aria-label={en ? "Close" : "Закрыть"}
        data-testid="first-result-offer-close"
        className="absolute right-2 top-2 inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <p className="pr-7 text-[15px] font-semibold">{en ? "Did you like the result?" : "Продолжим создавать?"}</p>
      <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
        {en
          ? "Choose a subscription for regular content. Your finished video stays available."
          : "Выбери подписку для регулярного контента. Уже созданное видео остаётся доступным."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="first-result-offer-pick"
          onClick={() => {
            close();
            onPickSubscription();
          }}
          className="inline-flex min-h-9 cursor-pointer items-center rounded-full bg-foreground px-3.5 text-[13px] font-semibold text-background hover:opacity-90"
        >
          {en ? "View subscriptions" : "Посмотреть подписки"}
        </button>
        <button
          type="button"
          onClick={close}
          className="inline-flex min-h-9 cursor-pointer items-center rounded-full px-3 text-[13px] text-muted-foreground hover:text-foreground"
        >
          {en ? "Not now" : "Не сейчас"}
        </button>
      </div>
    </div>
  );
}

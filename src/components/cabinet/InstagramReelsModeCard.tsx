import { useEffect, useState } from "react";
import { useT } from "@/lib/cabinet-i18n";
import type { InstagramReelsModeApi, InstagramReelsSetting } from "@/lib/instagram-trial";
import { InstagramReelsModePicker } from "./InstagramReelsModePicker";

/**
 * «Профиль» → «Как выкладывать Reels в Instagram»: режим по умолчанию для «Опубликовать» и автопубликации.
 * Можно выбрать и до подключения Instagram, сохраняется сразу на сервере.
 */
export function InstagramReelsModeCard({ api }: { api: InstagramReelsModeApi }) {
  const t = useT();
  const [value, setValue] = useState<InstagramReelsSetting>(api.value);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => setValue(api.value), [api.value]);

  if (!api.editable) return null;

  const change = async (next: InstagramReelsSetting) => {
    const prev = value;
    setValue(next);
    setStatus("saving");
    try {
      const res = await api.save(next);
      if (res.ok) setStatus("saved");
      else {
        setValue(prev);
        setStatus("error");
      }
    } catch {
      setValue(prev);
      setStatus("error");
    }
  };

  return (
    <section
      id="profile-instagram-mode"
      aria-label={t.reelsMode.title}
      className="mb-6 max-w-[720px] scroll-mt-20"
      data-testid="instagram-reels-mode"
    >
      <h3 className="text-[17px] font-semibold">{t.reelsMode.title}</h3>
      <div className="mt-3 rounded-lg border border-border bg-card p-3 sm:p-4">
        <InstagramReelsModePicker
          value={value}
          onChange={(next) => void change(next)}
          disabled={status === "saving"}
          idPrefix="profile"
        />
        <p className="mt-2 text-[12px] leading-snug text-muted-foreground">
          {t.reelsMode.appliesNew}
        </p>
        <p
          aria-live="polite"
          className={`mt-1 min-h-[1em] text-[12px] ${status === "error" ? "text-destructive" : "text-muted-foreground"}`}
        >
          {status === "saved" ? t.reelsMode.saved : status === "error" ? t.reelsMode.saveError : ""}
        </p>
      </div>
    </section>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Film, Image as ImageIcon, Images, UserRound } from "lucide-react";
import { listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { readGeneratedCache } from "@/lib/generated-cache";
import { formatPlanLabel, generatedPlannedAt, mskDateKey } from "@/lib/mediaplan-send";
import { parseDoc } from "@/lib/carousel";

const COPY = {
  ru: { title: "Картинки, карусели и видео в плане", day: "Картинки, карусели и видео на этот день" },
  en: { title: "Images, carousels and videos in the plan", day: "Images, carousels and videos for this day" },
} as const;

type Planned = { item: GeneratedItem; at: string };

/**
 * Готовый контент, отправленный в медиаплан из «Моего контента» (params.mediaplan_at).
 * Без даты - ближайшие слоты; с датой - только этот день по Москве.
 */
export function MediaplanGenerated({
  locale,
  nowMs,
  day,
  onOpenDay,
}: {
  locale: string;
  nowMs: number;
  day?: string | undefined;
  onOpenDay?: ((day: string) => void) | undefined;
}) {
  const [items, setItems] = useState<GeneratedItem[]>(() => readGeneratedCache() ?? []);
  useEffect(() => {
    let alive = true;
    listGeneratedContent()
      .then((res) => {
        if (alive && res?.ok) setItems(res.items);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const planned = useMemo<Planned[]>(() => {
    const list: Planned[] = [];
    for (const g of items) {
      if (g.hidden) continue;
      const at = generatedPlannedAt(g.params);
      if (!at) continue;
      const key = mskDateKey(Date.parse(at));
      if (day ? key !== day : Date.parse(at) < nowMs - 3600_000) continue;
      list.push({ item: g, at });
    }
    return list.sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 24);
  }, [items, day, nowMs]);

  if (!planned.length) return null;
  const c = COPY[locale.startsWith("en") ? "en" : "ru"];

  return (
    <section className="mt-5 min-w-0" data-testid="mediaplan-generated">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">{day ? c.day : c.title}</h3>
      <ul className="mt-2 flex min-w-0 gap-3 overflow-x-auto pb-1">
        {planned.map(({ item: g, at }) => {
          const Icon = g.kind === "image" ? ImageIcon : g.kind === "carousel" ? Images : g.kind === "avatar" ? UserRound : Film;
          const doc = g.kind === "carousel" ? parseDoc(g.params["carousel"]) : null;
          const title = doc?.slides[0]?.title || g.prompt;
          return (
            <li key={g.id} className="w-[112px] shrink-0">
              <button
                type="button"
                onClick={() => onOpenDay?.(mskDateKey(Date.parse(at)))}
                className="block w-full cursor-pointer text-left"
                data-testid="mediaplan-generated-item"
              >
                <span className="relative block aspect-[9/16] w-full overflow-hidden rounded-xl border border-border bg-muted">
                  {g.url && g.kind === "image" ? (
                    <img src={g.url} alt="" loading="lazy" className="size-full object-cover" />
                  ) : g.url && g.kind !== "carousel" ? (
                    <video src={g.url} muted playsInline preload="metadata" className="size-full object-cover" />
                  ) : (
                    <Icon className="absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  )}
                  <span className="absolute bottom-1.5 left-1.5 right-1.5 truncate rounded-full bg-[#2E2E2E] px-2 py-0.5 text-center text-[10px] font-semibold text-white">
                    {formatPlanLabel(at, locale)}
                  </span>
                </span>
                <span className="mt-1 block truncate text-[12px] text-foreground">{title}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

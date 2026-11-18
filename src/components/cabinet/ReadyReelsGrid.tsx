import { useServerFn } from "@tanstack/react-start";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { saveCalendarReelCaption } from "@/lib/calendar-caption.functions";
import type { ConnectedNetworks, PublishNetwork } from "@/lib/publish-targets";
import type { InstagramMusicApi, MusicChoice } from "@/lib/instagram-music";
import type { InstagramReelsSetting } from "@/lib/instagram-trial";
import type { ProfileTarget } from "@/lib/profile-sections";
import { CalendarReelCard, type CalendarDeleteResult } from "./CalendarReelCard";

/** Сетка готовых роликов во вкладке «Ролики с заголовками»: 2 колонки на телефоне, 4-5 на широком экране. */
export function ReadyReelsGrid({
  items,
  className,
  nowMs,
  captionPersistable = true,
  rewardPersistable = true,
  tone = "ty",
  onCaptionSaved,
  onDelete,
  connected,
  onPublish,
  onOpenProfile,
  music,
}: {
  items: CabinetCalendarItem[];
  className?: string;
  nowMs?: number;
  captionPersistable?: boolean;
  rewardPersistable?: boolean;
  tone?: "ty" | "vy";
  onCaptionSaved?: (p: { id: string; caption: string; codeWord: string; reward: string }) => void;
  onDelete?: (id: string) => Promise<CalendarDeleteResult>;
  connected?: ConnectedNetworks;
  onPublish?: (p: {
    id: string;
    batchId: string;
    platforms: PublishNetwork[];
    mode: "now" | "schedule";
    music?: MusicChoice;
    reels?: InstagramReelsSetting;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  onOpenProfile?: (section: ProfileTarget) => void;
  music?: InstagramMusicApi;
}) {
  const t = useT();
  const saveCaption = useServerFn(saveCalendarReelCaption);
  const now = nowMs ?? Date.now();
  if (!items.length) return null;
  return (
    <ul
      aria-label={t.library.ready}
      className={cn("mt-6 grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4 xl:grid-cols-5", className)}
    >
      {items.map((item) => (
        <li key={item.id} className="min-w-0">
          <CalendarReelCard
            item={item}
            nowMs={now}
            layout="tile"
            captionPersistable={captionPersistable}
            rewardPersistable={rewardPersistable}
            tone={tone}
            {...(onCaptionSaved ? { onSaved: onCaptionSaved } : {})}
            {...(onDelete ? { onDelete } : {})}
            {...(connected ? { connected } : {})}
            {...(onPublish ? { onPublish } : {})}
            {...(music ? { music } : {})}
            {...(onOpenProfile ? { onOpenProfile } : {})}
            onSave={async ({ id, caption, codeWord, reward }) => {
              const res = await saveCaption({ data: { outputId: id, caption, codeWord, reward } });
              if (!res.ok) return { ok: false as const, error: res.error };
              return res;
            }}
          />
        </li>
      ))}
    </ul>
  );
}

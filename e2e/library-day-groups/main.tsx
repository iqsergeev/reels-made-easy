/**
 * Стенд для скриншотов «Библиотеки»: выдуманные ролики с разными датами сборки, без входа.
 * Параметры: lang=ru|en
 */
import { createRoot } from "react-dom/client";
import "@/styles.css";
import { LibraryGrid } from "@/components/cabinet/LibraryGrid";
import { LangProvider } from "@/lib/i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";

const params = new URLSearchParams(location.search);
const lang = params.get("lang") === "en" ? "en" : "ru";
const now = new Date("2026-12-05T21:00:00+03:00");

const reel = (
  id: string,
  hook: string,
  createdAt: string,
  scheduledFor: string,
  extra: Partial<CabinetCalendarItem> = {},
): CabinetCalendarItem => ({
  id,
  hook,
  caption: hook,
  codeWord: "",
  reward: "",
  lang: lang === "en" ? "en" : "ru",
  kind: "regular",
  publishStatus: "none",
  scheduledFor,
  createdAt,
  url: "",
  downloadUrl: "",
  ...extra,
});

const items: CabinetCalendarItem[] = [
  reel("t1", lang === "en" ? "Hook from this evening" : "Хук с вечерней съёмки", "2026-12-05T18:30:00+03:00", "2026-12-08T10:00:00+03:00"),
  reel("t2", lang === "en" ? "Morning take" : "Утренний дубль", "2026-12-05T09:15:00+03:00", "2026-12-08T12:00:00+03:00"),
  reel("y1", lang === "en" ? "Yesterday late" : "Вчера поздно вечером", "2026-12-04T23:40:00+03:00", "2026-12-07T10:00:00+03:00"),
  reel("y2", lang === "en" ? "Yesterday afternoon" : "Вчера днём", "2026-12-04T14:00:00+03:00", "2026-12-07T12:00:00+03:00"),
  reel("d1", lang === "en" ? "Third of December" : "Ролик за третье декабря", "2026-12-03T16:00:00+03:00", "2026-12-06T10:00:00+03:00"),
  reel(
    "out",
    lang === "en" ? "Already published" : "Уже вышел",
    "2026-12-01T11:00:00+03:00",
    "2026-12-01T18:00:00+03:00",
    {
      publishStatus: "published",
      publications: [
        {
          platform: "instagram",
          status: "published",
          publishedAt: "2026-12-01T18:05:00+03:00",
        },
      ],
    },
  ),
  reel("old", lang === "en" ? "From last year" : "Ролик прошлого года", "2025-12-04T12:00:00+03:00", "2025-12-04T18:00:00+03:00"),
];

function Harness() {
  return (
    <LangProvider initialLang={lang} initialSource="saved">
      <div className="min-h-dvh bg-background text-foreground">
        <div className="mx-auto w-full min-w-0 max-w-[1280px] px-3 py-4 sm:px-5">
          <h1 className="text-[22px] font-semibold leading-tight">
            {lang === "en" ? "Library" : "Библиотека"}
          </h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {lang === "en" ? "approved reels · 7" : "подтверждённые ролики · 7"}
          </p>
          <LibraryGrid
            items={items}
            nowMs={now.getTime()}
            views={new Map()}
            reelCard={() => null}
            onOpenDay={() => {}}
            onCreate={() => {}}
          />
        </div>
      </div>
    </LangProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HookModeSwitch } from "@/components/cabinet/HookModeSwitch";
import { ReelStylePicker } from "@/components/cabinet/ReelStylePicker";
import { YapingDailyPlan } from "@/components/cabinet/YapingDailyPlan";
import { LangProvider } from "@/lib/i18n";
import { loadScenarioAuthorContext } from "@/lib/overlays.server";
import { runOverlayUploads, type OverlayUploadRunnerApi } from "@/lib/overlay-upload-runner";
import {
  buildOkiLowBackingsText,
  notifyLowBackingsEverywhere,
  shouldSendLowBackingsReminder,
} from "@/lib/backing-low-reminder.server";
import {
  buildContinuousTeleprompterScript,
  DAILY_PLAN_BATCH_CARDS,
  DAILY_PLAN_MAX_CARDS,
  type YapingDailyCard,
} from "@/lib/yaping-daily";
import { generateDailyPlan } from "@/lib/yaping-daily.server";
import { pickNextYappingSlot } from "@/lib/yapping-recording.server";
import { YAPPING_CONTINUOUS_MAX_SECONDS } from "@/lib/use-yapping-recorder";

afterEach(cleanup);

function fakeFile(name: string, size = 1024, type = "video/mp4"): File {
  return new File([new Uint8Array(Math.min(size, 32))], name, { type });
}

describe("Сценарные подложки, массовая загрузка, напоминания и Яппинг", () => {
  it("loadScenarioAuthorContext объединяет profiles + author_profiles + account_analyses", async () => {
    const db = {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => {
              if (table === "profiles") {
                return {
                  data: {
                    niche: "Психология",
                    niche_subtype: "Отношения",
                    brief_product: "Консультации",
                    brief_audience: "Женщины 28-40",
                    brief_tone: "ty",
                    about: "10 лет практики",
                  },
                };
              }
              if (table === "author_profiles") {
                return {
                  data: {
                    profile: { pains: ["выгорание", "тревога"], themes: ["границы"] },
                    memory_portrait: "Живой прямой стиль без канцелярита",
                    status: "confirmed",
                  },
                };
              }
              return { data: null };
            },
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: async () => ({
                    data: {
                      brand_profile: { positioning: "Практическая психология без воды" },
                      analyzed_at: "2026-12-23T10:00:00Z",
                    },
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
    };
    const ctx = await loadScenarioAuthorContext(db as never, "u-1");
    expect(ctx.niche).toBe("Психология");
    expect(ctx.product).toBe("Консультации");
    expect(ctx.audience).toBe("Женщины 28-40");
    expect(ctx.memoryFacts).toContain("10 лет практики");
    expect(ctx.memoryFacts).toContain("выгорание");
    expect(ctx.memoryFacts).toContain("Практическая психология без воды");
  });

  it("HookModeSwitch и ReelStylePicker снова дают выбор «Простой» / «Сценарный»", () => {
    const onHook = vi.fn();
    const onStyle = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <HookModeSwitch value="simple" onChange={onHook} />
        <ReelStylePicker value="simple" onChange={onStyle} />
      </LangProvider>,
    );
    expect(screen.getByTestId("hook-mode-switch-simple")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("hook-mode-switch-scenario")).toBeInTheDocument();
    expect(screen.getByTestId("reel-style-simple")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("reel-style-scenario")).toBeInTheDocument();
    // «Простой» больше не переключается принудительно на «Сценарный».
    expect(onHook).not.toHaveBeenCalledWith("scenario");
    expect(onStyle).not.toHaveBeenCalledWith("scenario");
    fireEvent.click(screen.getByTestId("hook-mode-switch-scenario"));
    expect(onHook).toHaveBeenCalledWith("scenario");
    fireEvent.click(screen.getByTestId("reel-style-scenario"));
    expect(onStyle).toHaveBeenCalledWith("scenario");
  });

  it("runOverlayUploads загружает пачку с очередью, не падает на одной ошибке и вызывает finalizeBulk один раз", async () => {
    let seq = 0;
    const finalizeBulk = vi.fn(async ({ overlayIds }: { overlayIds: string[] }) => ({
      ok: true as const,
      synced: overlayIds.length,
      queued: 1,
      scheduled: 1,
    }));
    const api: OverlayUploadRunnerApi = {
      uploadInit: vi.fn(async ({ fileName }) => {
        seq += 1;
        return {
          ok: true as const,
          overlayId: `ov-${seq}`,
          filePath: `u1/${fileName}`,
          uploadUrl: `https://storage.example/${fileName}`,
          token: "tok",
        };
      }),
      uploadFile: vi.fn(async (url, _file, onProgress) => {
        onProgress?.(100);
        return !url.includes("broken");
      }),
      confirm: vi.fn(async ({ overlayId }) => ({
        ok: true as const,
        overlay: {
          id: overlayId,
          fileName: `${overlayId}.mp4`,
          filePath: `u1/${overlayId}.mp4`,
          fileSize: 1024,
          contentType: "video/mp4",
          previewUrl: null,
          videoUrl: null,
          duration: 6,
          usedCount: 0,
          lastUsedAt: null,
          createdAt: "2026-12-23T12:00:00Z",
        },
      })),
      remove: vi.fn(async () => ({ ok: true })),
      finalizeBulk,
    };

    const files = [fakeFile("a.mp4"), fakeFile("broken.mp4"), fakeFile("c.mp4"), fakeFile("d.mov", 1024, "")];
    const progress = vi.fn();
    const res = await runOverlayUploads(api, files, { onProgress: progress, concurrency: 2 });

    expect(res.uploaded).toHaveLength(3);
    expect(res.failed).toHaveLength(1);
    expect(res.failed[0]?.file.name).toBe("broken.mp4");
    expect(finalizeBulk).toHaveBeenCalledTimes(1);
    expect(finalizeBulk.mock.calls[0]?.[0].overlayIds).toHaveLength(3);
  }, 15_000);

  it("notifyLowBackingsEverywhere отправляет напоминание и в Telegram, и в чат OKI при <= 3 подложках", async () => {
    expect(shouldSendLowBackingsReminder(0)).toBe(true);
    expect(shouldSendLowBackingsReminder(3)).toBe(true);
    expect(shouldSendLowBackingsReminder(4)).toBe(false);

    const text = buildOkiLowBackingsText({ backingsCount: 2, tomorrowReady: 1, tomorrowNeeded: 3 });
    expect(text).toContain("осталось 2");
    expect(text).not.toContain("—");

    const sendTelegram = vi.fn(async () => true);
    const saveOkiTurn = vi.fn(async () => true);
    const out = await notifyLowBackingsEverywhere(
      "u-1",
      { backingsCount: 0, tomorrowReady: 0, tomorrowNeeded: 3 },
      new Date("2026-12-23T12:00:00Z"),
      { sendTelegram, saveOkiTurn },
    );
    expect(out).toEqual({ telegram: true, okiChat: true });
    expect(sendTelegram).toHaveBeenCalledTimes(1);
    expect(saveOkiTurn).toHaveBeenCalledTimes(1);
  });

  it("Яппинг: генерирует 30 сценариев тремя пачками, собирает непрерывный телесуфлёр и подбирает свободный слот", async () => {
    expect(DAILY_PLAN_MAX_CARDS).toBe(30);
    expect(DAILY_PLAN_BATCH_CARDS).toBe(30);
    expect(YAPPING_CONTINUOUS_MAX_SECONDS).toBe(900);

    let batchNum = 0;
    const result = await generateDailyPlan(
      "ru",
      {
        enabled: true,
        canUse: async () => true,
        readProfile: async () => ({
          niche: "Маркетинг",
          niche_subtype: null,
          brief_product: "Запуски",
          brief_audience: "Эксперты",
          brief_tone: "ty",
          about: "Помогаю с продажами",
        }),
        takeSlot: () => true,
        writeJson: async () => {
          batchNum += 1;
          const cards = Array.from({ length: 10 }, (_, i) => ({
            topic: `Тема ${batchNum}-${i + 1} про Reels и продажи`,
            hook: `Сильный заход ${batchNum}-${i + 1} для твоей аудитории.`,
            timing: "25-35 сек",
            script:
              "Сильный заход для твоей аудитории. Вот первая короткая мысль без лишней воды, чтобы зритель досмотрел ролик до самого конца. А вот конкретный шаг, который можно проверить уже сегодня вечером и увидеть результат на охватах.",
          }));
          return JSON.stringify({ cards });
        },
      },
      "default",
      30,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.plan.cards).toHaveLength(30);
      const continuous = buildContinuousTeleprompterScript(result.plan.cards.slice(0, 3), "ru");
      expect(continuous).toContain("Ролик 1 из 3");
      expect(continuous).toContain("Ролик 3 из 3");
    }

    const now = new Date("2026-12-23T08:00:00Z"); // 11:00 MSK
    const occupied = new Set(["2026-12-23T09:00:00.000Z"]); // 12:00 MSK taken
    const nextSlot = pickNextYappingSlot(["12:00", "16:00", "20:00"], occupied, now);
    expect(nextSlot).toBe("2026-12-23T13:00:00.000Z"); // 16:00 MSK
  });

  it("YapingDailyPlan отображает кнопки 30 сценариев, непрерывной записи и тумблер автопубликации", () => {
    const cards: YapingDailyCard[] = [
      { id: "1", topic: "Тема 1", hook: "Хук 1", timing: "25-35 сек", script: "Текст один для телесуфлёра.", done: true },
      { id: "2", topic: "Тема 2", hook: "Хук 2", timing: "25-35 сек", script: "Текст два для телесуфлёра.", done: false },
    ];
    render(
      <YapingDailyPlan
        lang="ru"
        cards={cards}
        activeCardId="2"
        busyPlan={false}
        busyCardId={null}
        disabled={false}
        onRefreshPlan={vi.fn()}
        onGenerate30={vi.fn()}
        onStartContinuous={vi.fn()}
        autoPublish={true}
        onToggleAutoPublish={vi.fn()}
        onSendToPrompter={vi.fn()}
        onToggleDone={vi.fn()}
        onSaveCard={vi.fn()}
        onReplaceCard={vi.fn()}
        onAiReviseCard={vi.fn(async () => true)}
      />,
    );
    expect(screen.getByTestId("yaping-generate-30")).toBeInTheDocument();
    expect(screen.getByTestId("yaping-continuous-mode")).toBeInTheDocument();
    expect(screen.getByTestId("yaping-autopublish-toggle")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("yaping-daily-goal")).toHaveTextContent("1 из 3");
  });
});

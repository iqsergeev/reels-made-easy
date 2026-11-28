import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const act = vi.fn();
vi.mock("@/lib/onboarding-chat.functions", () => ({
  getOnboardingChat: vi.fn(),
  onboardingChatAct: (...a: unknown[]) => act(...a),
  saveChatHelpTurn: vi.fn(),
  getChatHelpTurns: vi.fn(),
}));

import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { OnboardingChat } from "@/components/cabinet/OnboardingChat";
import type { FeedUpload } from "@/components/cabinet/ChatBackingsDock";
import { applyOnboardingTier, ONB_START, type OnbState } from "@/lib/onboarding-chat";
import { dedupePaywall } from "@/lib/chat-timeline";

afterEach(() => {
  cleanup();
  act.mockReset();
});

const Q = ru.onboardingChat.q;

const atBackings = (): OnbState => ({
  ...applyOnboardingTier(ONB_START, false),
  step: "backings",
  answers: { focus: "Я фитнес-тренер" },
  direction: { niche: "blog", subtype: "фитнес", source: "ai", confirmed: true, label: "фитнес для мам" },
  results: { headlines: [], hooks: [{ text: "Хук 1", caption: "" }], scripts: [], checks: [], generatedAt: "g" },
});

const up = (id: string, patch: Partial<FeedUpload> = {}): FeedUpload => ({
  id,
  name: `${id}.mp4`,
  previewUrl: null,
  isImage: false,
  percent: null,
  status: "uploading",
  batch: 1,
  ...patch,
});

function renderChat(
  items: { path: string; name: string }[],
  uploads: FeedUpload[],
  extra: Record<string, unknown> = {},
) {
  const onFiles = vi.fn();
  const onRetry = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OnboardingChat
        variant="tab"
        initialState={atBackings()}
        onDone={vi.fn()}
        backings={{ items, onUpload: vi.fn(), accept: "video/*", onFiles, uploads, onRetry }}
        {...extra}
      />
    </LangProvider>,
  );
  return { onFiles, onRetry };
}

describe("загрузка подложек видна в ленте", () => {
  it("выбор файлов из кнопки - нативный input внутри кнопки, файлы уходят в загрузку", () => {
    const { onFiles } = renderChat([], []);
    const input = screen.getByTestId("onb-backings-input") as HTMLInputElement;
    expect(input.closest("label")).toBe(screen.getByTestId("onb-backings-upload"));
    const file = new File(["x"], "me.mp4", { type: "video/mp4" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFiles).toHaveBeenCalledWith([file]);
  });

  it("карточка на каждое видео: спиннер без размера, %, «готово», ошибка с «Повторить»; кнопка - «Загружаю 2 из 3»", () => {
    const { onRetry } = renderChat(
      [{ path: "u/a.mp4", name: "a.mp4" }],
      [
        up("a", { status: "done", percent: 100 }),
        up("b", { percent: 42 }),
        up("c"),
        up("d", { status: "error", error: ru.chatFlow.uploadFailed, batch: 0 }),
      ],
    );
    const cards = screen.getAllByTestId("onb-upload-card");
    expect(cards.map((c) => c.dataset["status"])).toEqual(["done", "uploading", "uploading", "error"]);
    expect(cards[0]!.textContent).toContain(Q.backingStatusDone);
    expect(cards[1]!.textContent).toContain("42%");
    expect(cards[1]!.textContent).toContain(Q.backingStatusUploading);
    expect(cards[2]!.querySelector(".onb-indeterminate")).not.toBeNull();
    expect(cards[3]!.textContent).toContain(ru.chatFlow.uploadFailed);
    fireEvent.click(screen.getByTestId("onb-upload-retry"));
    expect(onRetry).toHaveBeenCalledWith("d");
    const btn = screen.getByTestId("onb-backings-upload");
    expect(btn.textContent).toContain(Q.backingsUploading(2, 3));
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    expect((screen.getByTestId("onb-backings-input") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: Q.backingsContinue })).toBeDisabled();
  });

  it("«Показать хуки» - сразу пузырь «Подбираю хуки под твои подложки…», кнопка выключена", async () => {
    let resolve: (v: unknown) => void = () => undefined;
    act.mockReturnValue(new Promise((r) => (resolve = r)));
    renderChat([{ path: "u/a.mp4", name: "a.mp4" }], []);
    fireEvent.click(screen.getByRole("button", { name: Q.backingsContinue }));
    await waitFor(() => expect(screen.getByTestId("onb-generating").textContent).toContain(Q.hooksPicking));
    expect(screen.getByRole("button", { name: Q.hooksPickingShort })).toBeDisabled();
    // Индикатор - внизу ленты, под кнопками подложек.
    expect(
      screen.getByTestId("onb-backings").compareDocumentPosition(screen.getByTestId("onb-generating")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    resolve({ ok: false, error: "Сбой" });
    await waitFor(() => expect(screen.queryByTestId("onb-generating")).toBeNull());
    // Ошибка - «Повторить» снова подбирает хуки.
    act.mockResolvedValue({ ok: false, error: "Сбой" });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.onboardingChat.retry) }));
    await waitFor(() => expect(act).toHaveBeenCalledTimes(2));
  });

  it("закреплённая кнопка оплаты стоит прямо над полем ввода", () => {
    renderChat([], [], { composerPin: <button type="button">Оформить подписку за 1 590 ₽</button> });
    const pin = screen.getByTestId("chat-composer-pin");
    const composer = screen.getByTestId("onb-composer");
    expect(composer.contains(pin)).toBe(true);
    expect(pin.compareDocumentPosition(screen.getByTestId("chat-composer-box")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("оплата не повторяется подряд", () => {
  const isPay = (id: string) => id.startsWith("pay");
  it("из двух соседних остаётся последнее", () => {
    const r = dedupePaywall(
      [
        { id: "history", kind: "history", at: 0 },
        { id: "upsell-reels", kind: "upsell", at: 5 },
        { id: "pay-1", kind: "job", at: 6 },
        { id: "pay-2", kind: "job", at: 7 },
      ],
      isPay,
    );
    expect(r.items.map((i) => i.id)).toEqual(["history", "pay-1", "pay-2"]);
    expect([...r.quiet]).toEqual(["pay-1"]);
  });

  it("разделённые обычным сообщением - оба остаются", () => {
    const r = dedupePaywall(
      [
        { id: "upsell-reels", kind: "upsell", at: 5 },
        { id: "t1", kind: "turn", at: 6 },
        { id: "pay-1", kind: "job", at: 7 },
      ],
      isPay,
    );
    expect(r.items).toHaveLength(3);
    expect(r.quiet.size).toBe(0);
  });
});

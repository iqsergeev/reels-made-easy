import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GeneratedPlanCard } from "@/components/cabinet/GeneratedPlanCard";
import { generatedToCalendarItem } from "@/lib/mediaplan-generated-item";
import type { GeneratedItem } from "@/lib/content.functions";

const saveMock = vi.fn(async (arg: { data: { id: string; caption: string } }) => ({
  ok: true as const,
  caption: arg.data.caption,
  scheduledFor: "2026-12-27T10:00:00.000Z",
}));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@/lib/generated-caption.functions", () => ({
  saveGeneratedReelCaption: (arg: { data: { id: string; caption: string } }) => saveMock(arg),
}));

const CAPTION = "Хочешь, чтобы твои ролики цепляли с первых секунд? - ссылка в шапке профиля";

function aiItem(params: Record<string, unknown> = {}) {
  const g = {
    id: "4555e177-007a-41e2-b56f-50bd69007b48",
    kind: "video",
    model: "muse-video-2",
    prompt: "AI ролик про хук",
    params: { mediaplan_at: "2099-12-27T10:00:00.000Z", sound: true, ...params },
    status: "ready",
    url: "",
    live: true,
    aspect: "9:16",
    hidden: false,
    createdAt: "",
  } as unknown as GeneratedItem;
  return generatedToCalendarItem(g)!;
}

afterEach(() => {
  cleanup();
  saveMock.mockClear();
});

describe("Карточка AI-ролика: описание", () => {
  it("показывает описание и сохраняет новое, не трогая слот", async () => {
    const onUpdated = vi.fn();
    render(<GeneratedPlanCard item={aiItem({ publish_caption: "Старое описание" })} locale="ru" nowMs={Date.now()} onUpdated={onUpdated} />);
    expect(screen.getByTestId("mediaplan-generated-caption-text").textContent).toBe("Старое описание");
    fireEvent.click(screen.getByTestId("mediaplan-generated-caption-edit"));
    fireEvent.change(screen.getByTestId("mediaplan-generated-caption-input"), { target: { value: CAPTION } });
    fireEvent.click(screen.getByTestId("mediaplan-generated-caption-save"));
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    expect(saveMock.mock.calls[0]![0]).toEqual({ data: { id: "4555e177-007a-41e2-b56f-50bd69007b48", caption: CAPTION } });
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
    const updated = onUpdated.mock.calls[0]![0] as GeneratedItem;
    expect(updated.params["publish_caption"]).toBe(CAPTION);
    expect(updated.params["mediaplan_at"]).toBe("2099-12-27T10:00:00.000Z");
    expect(updated.params["sound"]).toBe(true);
  });

  it("без описания предлагает добавить его", () => {
    render(<GeneratedPlanCard item={aiItem()} locale="ru" nowMs={Date.now()} />);
    expect(screen.getByTestId("mediaplan-generated-caption-text").textContent).toBe("Описания пока нет");
    expect(screen.getByTestId("mediaplan-generated-caption-edit").textContent).toBe("Добавить описание");
  });
});

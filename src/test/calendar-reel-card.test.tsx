import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CalendarReelCard } from "@/components/cabinet/CalendarReelCard";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { reelCaption } from "@/lib/hook-text";
import { LangProvider } from "@/lib/i18n";

const nowMs = new Date("2026-11-16T12:00:00+03:00").getTime();
const hook = "Клиенту не нужна твоя консультация — ему нужно решение";
const caption = `${hook}\n\nНапиши «ГАЙД» в комментариях\n\nДополнительный абзац, чтобы подпись не уместилась в три строки и появилась ссылка «Показать полностью».`;

function item(over: Partial<CabinetCalendarItem> = {}): CabinetCalendarItem {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    hook,
    caption,
    codeWord: "ГАЙД",
    reward: "прайс-лист",
    lang: "ru",
    kind: "regular",
    scheduledFor: "2026-11-16T18:00:00+03:00",
    publishStatus: "none",
    url: "",
    downloadUrl: "",
    ...over,
  };
}

function renderCard(props: Partial<ComponentProps<typeof CalendarReelCard>> = {}) {
  const onSave = props.onSave ?? vi.fn(async ({ caption, codeWord, reward, id }) => ({
    ok: true as const,
    caption,
    codeWord,
    reward,
    id,
  }));
  const onSaved = props.onSaved ?? vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <CalendarReelCard
        item={item()}
        nowMs={nowMs}
        timeControl="18:00"
        captionPersistable
        onSave={onSave}
        onSaved={onSaved}
        {...props}
      />
    </LangProvider>,
  );
  return { onSave, onSaved };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("CalendarReelCard", () => {
  it("shows a clamped caption and a code-word chip under the hook", () => {
    renderCard();
    expect(screen.getByText(hook)).toBeInTheDocument();
    expect(screen.getByText("Описание")).toBeInTheDocument();
    expect(screen.getByText("Показать полностью")).toBeInTheDocument();
    expect(screen.getByText("ГАЙД")).toBeInTheDocument();
    expect(screen.getByText("прайс-лист")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Сохранить" })).toBeNull();
  });

  it("always shows the code word, or «без кодового слова»", () => {
    renderCard({ item: item({ codeWord: "", reward: "", caption: "Напиши «ГАЙД» в комментариях" }) });
    expect(screen.getByText("без кодового слова")).toBeInTheDocument();
    expect(screen.queryByText("прайс-лист")).toBeNull();
  });

  it("opens an editor on card click and saves caption and code word", async () => {
    const { onSave, onSaved } = renderCard();
    fireEvent.click(screen.getByText(hook));
    expect(screen.getByRole("button", { name: "Сохранить" })).toBeInTheDocument();
    const captionField = screen.getByRole("textbox", { name: "Описание" });
    const wordField = screen.getByRole("textbox", { name: "Кодовое слово" });
    const rewardField = screen.getByRole("textbox", { name: "Что получит подписчик" });
    fireEvent.change(captionField, { target: { value: "Новое описание поста" } });
    fireEvent.change(wordField, { target: { value: "урок" } });
    fireEvent.change(rewardField, { target: { value: "чек-лист" } });
    expect((wordField as HTMLInputElement).value).toBe("УРОК");
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        id: "11111111-1111-1111-1111-111111111111",
        caption: "Новое описание поста",
        codeWord: "УРОК",
        reward: "чек-лист",
      });
      expect(onSaved).toHaveBeenCalled();
    });
  });

  it.each([
    {
      name: "scheduled",
      over: { publishStatus: "scheduled" as const, scheduledFor: "2026-11-16T18:00:00+03:00" },
      time: "18:00",
      why: /уже стоит в очереди Instagram/,
    },
    {
      name: "published",
      over: { publishStatus: "published" as const },
      time: "18:00",
      why: /уже опубликован/,
    },
    {
      name: "past",
      over: { publishStatus: "none" as const, scheduledFor: "2026-11-16T09:00:00+03:00" },
      time: "09:00",
      why: /Время публикации уже прошло/,
    },
  ])("keeps $name reels read-only and explains why", ({ over, time, why }) => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CalendarReelCard
          item={item(over)}
          nowMs={nowMs}
          timeControl={time}
          captionPersistable
          onSave={vi.fn()}
        />
      </LangProvider>,
    );
    fireEvent.click(screen.getByText(hook));
    expect(screen.queryByRole("button", { name: "Сохранить" })).toBeNull();
    expect(screen.getByText(why)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Описание" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Кодовое слово" })).toBeDisabled();
  });

  it("lets the user change the code word before migration, but not a custom caption", async () => {
    const onSave = vi.fn(async ({ caption, codeWord }) => ({
      ok: true as const,
      caption: reelCaption(hook, codeWord),
      codeWord,
      captionSaved: false as const,
    }));
    renderCard({ captionPersistable: false, onSave });
    fireEvent.click(screen.getByText(hook));
    expect(screen.getByText(/Своё описание скоро можно будет сохранить/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Описание" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Кодовое слово" })).toBeEnabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Кодовое слово" }), { target: { value: "урок" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
  });

  it("shows a type chip: Охватный, На вашем видео or Экспертный", () => {
    const { unmount } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CalendarReelCard item={item({ kind: "reach" })} nowMs={nowMs} timeControl="09:00" onSave={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.getByText("Охватный")).toBeInTheDocument();
    unmount();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CalendarReelCard item={item({ kind: "expert" })} nowMs={nowMs} timeControl="13:00" onSave={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.getByText("Экспертный")).toBeInTheDocument();
  });

  it("defaults the fixture to the ordinary type chip", () => {
    renderCard();
    expect(screen.getByText("На вашем видео")).toBeInTheDocument();
  });
});

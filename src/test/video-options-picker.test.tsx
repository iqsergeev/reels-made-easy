import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { VideoOptionsPicker } from "@/components/cabinet/VideoOptionsPicker";
import { LangProvider } from "@/lib/i18n";
import { resolveChatSectionId } from "@/lib/cabinet-chat-links";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

afterEach(cleanup);

function wrap(ui: React.ReactNode) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      {ui}
    </LangProvider>,
  );
}

describe("режим и музыка у каждого ролика", () => {
  it("показывает три режима и музыку, по умолчанию - значения аккаунта", () => {
    wrap(<VideoOptionsPicker own={null} onChange={() => {}} idPrefix="t" />);
    expect(screen.getByTestId("video-options-t")).toBeTruthy();
    expect(screen.getByTestId("reels-mode-reels")).toBeTruthy();
    expect(screen.getByTestId("reels-mode-feed")).toBeTruthy();
    expect(screen.getByTestId("reels-mode-trial")).toBeTruthy();
    expect(screen.getByTestId("video-music-trending")).toBeTruthy();
    expect(screen.getByTestId("video-music-none")).toBeTruthy();
  });

  it("выбор режима и музыки отдаёт только изменённые поля", () => {
    const onChange = vi.fn();
    wrap(<VideoOptionsPicker own={null} onChange={onChange} idPrefix="t" />);
    fireEvent.click(screen.getByTestId("reels-mode-reels"));
    expect(onChange).toHaveBeenLastCalledWith({ mode: "reels" });
    fireEvent.click(screen.getByTestId("video-music-none"));
    expect(onChange).toHaveBeenLastCalledWith({ music: "none" });
  });

  it("ничего не меняется, пока блок disabled", () => {
    const onChange = vi.fn();
    wrap(<VideoOptionsPicker own={{ mode: "feed" }} onChange={onChange} disabled idPrefix="t" />);
    fireEvent.click(screen.getByTestId("reels-mode-reels"));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("раздела «Режимы» больше нет", () => {
  const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
  it("в меню кабинета нет пункта «Режимы», в группе «Настройки» остальные пункты на месте", () => {
    expect(cabinet).not.toMatch(/id:\s*"profile"/);
    expect(cabinet).not.toContain("CabinetProfile");
    expect(cabinet).toMatch(/id:\s*"unpack"/);
    expect(cabinet).toMatch(/id:\s*"keywords"/);
    expect(cabinet).not.toMatch(/id:\s*"socials"/);
    // «Модули» убраны из меню кабинета и живут только в блоке «Модули» окна «Мой аккаунт»;
    // старый ?section=modules открывает это окно.
    expect(cabinet).not.toMatch(/id:\s*"modules"/);
    expect(cabinet).not.toMatch(/screen === "modules"/);
    expect(cabinet).toContain('setSettingsFocus("modules")');
    expect(JSON.stringify(ru.nav)).not.toContain("Режимы");
    expect(JSON.stringify(en.nav)).not.toContain("Modes");
  });
  it("старые ссылки из чата ведут в «Цех»", () => {
    expect(resolveChatSectionId("profile")).toBe("studio");
    expect(resolveChatSectionId("modes")).toBe("studio");
  });
});

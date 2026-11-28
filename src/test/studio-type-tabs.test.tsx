import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StudioTypeTabs } from "@/components/cabinet/StudioTypeTabs";
import { STUDIO_KINDS } from "@/lib/studio-kind";
import { ExpertReelsStub } from "@/components/cabinet/ExpertReelsStub";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

function renderTabs(
  value: "reach" | "regular" | "expert" = "regular",
  onChange = vi.fn(),
) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <StudioTypeTabs value={value} onChange={onChange} visibleKinds={STUDIO_KINDS} />
    </LangProvider>,
  );
  return onChange;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("StudioTypeTabs", () => {
  it("shows four tabs in the recommended order, with Soon on expert", () => {
    renderTabs();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(4);
    expect(tabs[0]).toHaveTextContent("Ролики с заголовками");
    expect(tabs[1]).toHaveTextContent("Охватные ролики");
    expect(tabs[2]).toHaveTextContent("Экспертные ролики");
    expect(tabs[2]).toHaveTextContent("Скоро");
    expect(tabs[3]).toHaveTextContent("Нарезка видео");
    expect(tabs[3]).not.toHaveTextContent("Скоро");
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("Ролики с заголовками");
    expect(screen.getByText(ru.studio.regularLead)).toBeInTheDocument();
    expect(screen.queryByText(/Сначала выкладывайте охватные ролики/)).toBeNull();
  });

  it("switches to reach and shows its description", () => {
    const onChange = renderTabs("regular");
    fireEvent.click(screen.getByRole("tab", { name: "Охватные ролики" }));
    expect(onChange).toHaveBeenCalledWith("reach");
  });

  it("shows the reach lead when that tab is selected", () => {
    renderTabs("reach");
    expect(screen.getByText(ru.studio.reachLead)).toBeInTheDocument();
  });

  it("can hide reach and expert tabs for regular users", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <StudioTypeTabs value="regular" onChange={vi.fn()} visibleKinds={["regular", "cuts"]} />
      </LangProvider>,
    );
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toHaveTextContent("Ролики с заголовками");
    expect(tabs[1]).toHaveTextContent("Нарезка видео");
    expect(screen.queryByText("Охватные ролики")).toBeNull();
    expect(screen.queryByText("Экспертные ролики")).toBeNull();
    expect(screen.queryByText("Трендовые ролики")).toBeNull();
  });
});

describe("ExpertReelsStub", () => {
  it("is a coming-soon stub without vendor names or actions", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ExpertReelsStub />
      </LangProvider>,
    );
    expect(screen.getByText("Экспертные ролики")).toBeInTheDocument();
    expect(screen.getAllByText("Скоро").length).toBeGreaterThan(0);
    expect(screen.getByText(ru.studio.expertBody)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(document.body.textContent).not.toMatch(/ElevenLabs|HeyGen|API|ключ/i);
  });
});

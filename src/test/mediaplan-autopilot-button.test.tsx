import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/content.functions", () => ({ listGeneratedContent: vi.fn(async () => ({ ok: true, items: [], live: false })), createGeneration: vi.fn(), setGeneratedHidden: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/posting-slots.functions", () => ({ savePostingSlots: vi.fn() }));
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));

import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import { AutopilotSheet } from "@/components/cabinet/AutopilotSheet";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(cleanup);

const HINT = "Автопилот собирает ролики из подложек, ставит в медиаплан и, если включено, сам публикует";

function renderCalendar(extra: Partial<React.ComponentProps<typeof AutopostCalendar>> = {}) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopostCalendar
        tab="calendar"
        items={[]}
        autopostActive={false}
        onOpenProfile={() => undefined}
        onCreate={() => undefined}
        now={new Date("2026-12-14T08:00:00.000Z")}
        {...extra}
      />
    </LangProvider>,
  );
}

describe("кнопка «Автопилот» в «Медиаплане»", () => {
  it("стоит в шапке рядом с заголовком, с подсказкой, и открывает панель автопилота", () => {
    const onOpen = vi.fn();
    renderCalendar({ onOpenAutopilot: onOpen });
    const btn = screen.getByTestId("mediaplan-autopilot");
    expect(btn.textContent).toContain("Автопилот");
    expect(btn.getAttribute("title")).toBe(HINT);
    expect(ru.mediaplan.autopilotHint).toBe(HINT);
    expect(screen.getByRole("heading", { level: 1 }).parentElement?.parentElement?.contains(btn)).toBe(true);
    expect(btn.className).not.toMatch(/violet|purple|yellow|amber/);
    fireEvent.click(btn);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
  it("нет панели автопилота - кнопка не молчит, а показывает причину", () => {
    renderCalendar();
    expect(screen.queryByTestId("mediaplan-autopilot-note")).toBeNull();
    fireEvent.click(screen.getByTestId("mediaplan-autopilot"));
    expect(screen.getByTestId("mediaplan-autopilot-note").textContent).toBe(ru.backings.autopilotLockedHint);
  });
  it("нет второй кнопки внизу: «Автопилот» в медиаплане одна", () => {
    renderCalendar({ onOpenAutopilot: vi.fn() });
    expect(screen.getAllByTestId("mediaplan-autopilot")).toHaveLength(1);
  });
});

describe("лампочка автопилота в «Медиаплане» (1.468)", () => {
  const base = { available: true, tomorrowReady: 0, tomorrowNeeded: 0, shortage: false, onToggle: vi.fn(), onOpen: vi.fn() };
  it("включён: зелёная лампочка и «Автопилот включён»", () => {
    renderCalendar({ onOpenAutopilot: vi.fn(), autopilot: { ...base, enabled: true, locked: false, planOnly: true } });
    const st = screen.getByTestId("mediaplan-autopilot-status");
    expect(st.textContent).toBe("Автопилот включён");
    expect(st.getAttribute("data-on")).toBe("true");
    expect(st.className).toMatch(/emerald/);
    expect(st.className).not.toMatch(/violet|purple|yellow|amber/);
  });
  it("выключен или закрыт: серая лампочка и «Автопилот выключен»", () => {
    renderCalendar({ onOpenAutopilot: vi.fn(), autopilot: { ...base, enabled: true, locked: true } });
    const st = screen.getByTestId("mediaplan-autopilot-status");
    expect(st.textContent).toBe("Автопилот выключен");
    expect(st.getAttribute("data-on")).toBe("false");
  });
  it("нет состояния автопилота - лампочки нет", () => {
    renderCalendar();
    expect(screen.queryByTestId("mediaplan-autopilot-status")).toBeNull();
  });
});

describe("AutopilotSheet из «Медиаплана»", () => {
  const state = { enabled: false, available: true, tomorrowReady: 0, tomorrowNeeded: 0, shortage: false, locked: true, onToggle: vi.fn() };
  it("закрытый автопилот: показывает причину и не даёт включить", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopilotSheet open onClose={() => undefined} state={state} onToggle={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.getByTestId("autopilot-locked-hint").textContent).toBe(ru.backings.autopilotLockedHint);
    expect(screen.getByRole("switch").hasAttribute("disabled")).toBe(true);
  });
  it("включённый режим: текст про медиаплан, без «выйдут по расписанию»", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopilotSheet open onClose={() => undefined} state={{ ...state, enabled: true, locked: false, planOnly: true }} onToggle={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.getByText(ru.backings.autopilotPlanOn)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("выйдут по расписанию");
  });
});

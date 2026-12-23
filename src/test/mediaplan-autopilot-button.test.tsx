import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/content.functions", () => ({ listGeneratedContent: vi.fn(async () => ({ ok: true, items: [], live: false })), createGeneration: vi.fn(), setGeneratedHidden: vi.fn() }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({ ...(await importOriginal<typeof import("@tanstack/react-start")>()), useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/posting-slots.functions", () => ({ savePostingSlots: vi.fn() }));
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));

import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import { AutopilotSheet } from "@/components/cabinet/AutopilotSheet";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(cleanup);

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

describe("«Медиаплан» без дублирующего блока автопилота", () => {
  const base = {
    enabled: true,
    available: true,
    tomorrowReady: 3,
    tomorrowNeeded: 3,
    shortage: false,
    backingsCount: 5,
    publish: true,
    locked: false,
    onOpen: vi.fn(),
  };

  it("не показывает дублирующую кнопку «Автопилот», пилюлю статуса и строку готовности в теле «Медиаплана»", () => {
    renderCalendar({
      autopilot: base,
      onOpenAutopilot: vi.fn(),
      accounts: [
        { platform: "instagram", username: "alex.sergeev_live" },
        { platform: "tiktok", username: "avatarsergeev" },
      ],
    });
    expect(screen.getByRole("heading", { name: ru.mediaplan.title })).toBeInTheDocument();
    expect(screen.getByText(ru.mediaplan.lead)).toBeInTheDocument();
    expect(screen.getByTestId("account-handles").textContent).toContain("@alex.sergeev_live");
    expect(screen.getByTestId("account-handles").textContent).toContain("@avatarsergeev");
    expect(screen.queryByTestId("mediaplan-autopilot")).toBeNull();
    expect(screen.queryByTestId("mediaplan-autopilot-status")).toBeNull();
    expect(screen.queryByText(ru.backings.autopilotPlanOnPublishLabel)).toBeNull();
    expect(screen.queryByText(ru.backings.autopilotTomorrow(3, 3))).toBeNull();
  });
});

describe("AutopilotSheet по нажатию на верхнюю плашку", () => {
  const baseState = {
    enabled: true,
    available: true,
    tomorrowReady: 3,
    tomorrowNeeded: 3,
    shortage: false,
    backingsCount: 5,
    publish: true,
    planOnly: true,
    locked: false,
    onToggle: vi.fn(),
  };

  it("показывает описание автопилота, живой статус, подключённые соцсети и все тумблеры", () => {
    const onToggle = vi.fn();
    const onTogglePublish = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopilotSheet
          open
          onClose={() => undefined}
          state={baseState}
          accounts={[
            { platform: "instagram", username: "alex.sergeev_live" },
            { platform: "tiktok", username: "avatarsergeev" },
          ]}
          onToggle={onToggle}
          onTogglePublish={onTogglePublish}
        />
      </LangProvider>,
    );

    const info = screen.getByTestId("autopilot-sheet-info");
    expect(info.textContent).toContain(ru.backings.autopilotInfoTitle);
    expect(info.textContent).toContain(ru.backings.autopilotBenefitRoutine);
    expect(info.textContent).toContain(ru.backings.autopilotBenefitSchedule);
    expect(info.textContent).toContain(ru.backings.autopilotBenefitSupply);
    expect(info.textContent).not.toMatch(/—|тариф|контент-завод|Zernio/i);

    const status = screen.getByTestId("autopilot-sheet-status");
    expect(status.getAttribute("data-on")).toBe("true");
    expect(status.getAttribute("data-warning")).toBe("false");
    expect(status.textContent).toContain(ru.mediaplan.autopilotStatusPublishing);
    expect(screen.getByTestId("autopilot-sheet-tomorrow").textContent).toBe(ru.backings.autopilotTomorrow(3, 3));
    expect(screen.getByTestId("account-handles").textContent).toContain("@alex.sergeev_live");
    expect(screen.getByTestId("account-handles").textContent).toContain("@avatarsergeev");

    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(2);
    fireEvent.click(switches[0]!);
    expect(onToggle).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByTestId("autopilot-publish-switch"));
    expect(onTogglePublish).toHaveBeenCalledWith(false);
  });

  it("показывает жёлтое предупреждение и кнопку добавления подложек при нехватке запаса", () => {
    const onUploadMore = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopilotSheet
          open
          onClose={() => undefined}
          state={{ ...baseState, backingsCount: 1, tomorrowReady: 1, tomorrowNeeded: 3 }}
          onToggle={vi.fn()}
          onUploadMore={onUploadMore}
        />
      </LangProvider>,
    );

    const status = screen.getByTestId("autopilot-sheet-status");
    expect(status.getAttribute("data-warning")).toBe("true");
    expect(screen.getByTestId("autopilot-supply-warning")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ru.backings.uploadMore }));
    expect(onUploadMore).toHaveBeenCalledTimes(1);
  });

  it("закрытый автопилот: показывает причину и не даёт включить", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopilotSheet
          open
          onClose={() => undefined}
          state={{ ...baseState, enabled: false, locked: true, tomorrowReady: 0, tomorrowNeeded: 0 }}
          onToggle={vi.fn()}
        />
      </LangProvider>,
    );
    expect(screen.getByTestId("autopilot-locked-hint").textContent).toBe(ru.backings.autopilotLockedHint);
    expect(screen.getByRole("switch").hasAttribute("disabled")).toBe(true);
  });
});

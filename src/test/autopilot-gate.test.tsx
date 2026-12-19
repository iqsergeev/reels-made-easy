import { readFileSync, readdirSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AUTOPILOT_LOCKED_RU,
  autopilotConditions,
  isAutopilotLockedError,
  unlockedFromFacts,
  type AutopilotFacts,
} from "@/lib/autopilot-gate";
import { AutopilotHeaderToggle } from "@/components/cabinet/AutopilotHeaderToggle";
import { AutopilotPanel } from "@/components/cabinet/AutopilotPanel";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

const flagRow = vi.hoisted(() => ({ value: { gallery_autopilot: true } as { gallery_autopilot: boolean } | null }));
const unlocked = vi.hoisted(() => ({ value: false }));
const tables = vi.hoisted(() => ({ touched: [] as string[], rpc: [] as string[] }));

vi.mock("@/integrations/supabase/client.server", () => {
  const supabaseAdmin = {
    from(table: string) {
      tables.touched.push(table);
      const q = {
        select: () => q,
        eq: () => q,
        limit: () => q,
        maybeSingle: async () => ({ data: table === "profiles" ? flagRow.value : null, error: null }),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null }),
      };
      return q;
    },
    rpc(name: string) {
      tables.rpc.push(name);
      return Promise.resolve({ data: unlocked.value, error: null });
    },
  };
  return { supabaseAdmin };
});

afterEach(() => {
  cleanup();
  tables.touched.length = 0;
  tables.rpc.length = 0;
  unlocked.value = false;
  flagRow.value = { gallery_autopilot: true };
});

const ALL: AutopilotFacts = { chatDone: true, batches: 3, readyBatches: 1, demoUsed: 5, paid: false };

describe("условия открытия автопилота", () => {
  it("открыт только когда выполнены все три: экспресс, первые ролики, этап оплаты", () => {
    expect(unlockedFromFacts(ALL)).toBe(true);
    expect(unlockedFromFacts({ ...ALL, paid: true, demoUsed: 1 })).toBe(true);
    expect(autopilotConditions(ALL)).toEqual({ express: true, firstReels: true, paymentStage: true });
  });

  it("новый аккаунт закрыт", () => {
    expect(unlockedFromFacts({ batches: 0, readyBatches: 0, demoUsed: 0, paid: false })).toBe(false);
  });

  it("без быстрой базы знаний о тебе закрыт, даже если оплата есть", () => {
    expect(unlockedFromFacts({ batches: 0, readyBatches: 0, demoUsed: 0, paid: true })).toBe(false);
    expect(autopilotConditions({ batches: 0, readyBatches: 0, demoUsed: 0, paid: true }).express).toBe(false);
  });

  it("без готовых роликов закрыт (ролики только в очереди)", () => {
    expect(unlockedFromFacts({ ...ALL, readyBatches: 0 })).toBe(false);
  });

  it("без этапа оплаты закрыт: демо не израсходовано и подписки нет", () => {
    expect(unlockedFromFacts({ ...ALL, demoUsed: 2 })).toBe(false);
    expect(autopilotConditions({ ...ALL, demoUsed: 2 }).paymentStage).toBe(false);
  });

  it("экспресс засчитывается по подтверждённому направлению и хукам или полной базы знаний о тебе", () => {
    const chatState = { direction: { confirmed: true }, results: { hooks: ["a"] } };
    expect(autopilotConditions({ batches: 0, readyBatches: 0, demoUsed: 0, paid: false, chatState }).express).toBe(true);
    expect(autopilotConditions({ batches: 0, readyBatches: 0, demoUsed: 0, paid: false, fullUnpack: true }).express).toBe(true);
  });

  it("ошибка базы autopilot_locked распознаётся", () => {
    expect(isAutopilotLockedError({ message: "autopilot_locked" })).toBe(true);
    expect(isAutopilotLockedError({ message: "other" })).toBe(false);
    expect(isAutopilotLockedError(null)).toBe(false);
  });
});

describe("миграция: по умолчанию выключен, включить нельзя без условий", () => {
  const dir = "drizzle/migrations";
  const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();

  it("последнее значение по умолчанию у gallery_autopilot - false", () => {
    let last: string | null = null;
    for (const f of files) {
      const sql = readFileSync(`${dir}/${f}`, "utf8");
      for (const m of sql.matchAll(/gallery_autopilot\s+boolean\s+NOT NULL\s+DEFAULT\s+(true|false)/gi)) last = m[1]!.toLowerCase();
      for (const m of sql.matchAll(/ALTER COLUMN gallery_autopilot SET DEFAULT\s+(true|false)/gi)) last = m[1]!.toLowerCase();
    }
    expect(last).toBe("false");
  });

  it("RPC включения, триггер и сброс существующих аккаунтов на месте", () => {
    const sql = readFileSync(`${dir}/0052_autopilot_gate.sql`, "utf8");
    expect(sql).toMatch(/SET DEFAULT false/);
    expect(sql).toMatch(/FUNCTION public\.set_profile_gallery_autopilot[\s\S]*autopilot_locked/);
    expect(sql).toMatch(/CREATE TRIGGER profiles_autopilot_guard[\s\S]*BEFORE INSERT OR UPDATE OF gallery_autopilot/);
    expect(sql).toMatch(/UPDATE public\.profiles p\s+SET gallery_autopilot = false[\s\S]*NOT public\._autopilot_conditions/);
    // Трогаем только флаг: ни удалений, ни других колонок.
    expect(sql).not.toMatch(/DELETE\s+FROM/i);
    expect(sql).toMatch(/_autopilot_conditions\(uuid\) FROM PUBLIC, anon, authenticated/);
    const journal = JSON.parse(readFileSync(`${dir}/meta/_journal.json`, "utf8")) as { entries: { tag: string }[] };
    expect(journal.entries.some((e) => e.tag === "0052_autopilot_gate")).toBe(true);
  });

  it("при создании профиля автопилот не включается: триггер регистрации только вставляет user_id", () => {
    const sql = files.map((f) => readFileSync(`${dir}/${f}`, "utf8")).join("\n");
    expect(sql).not.toMatch(/INSERT INTO public\.profiles \([^)]*gallery_autopilot/i);
  });
});

describe("сервер: закрытый автопилот не работает", () => {
  it("флаг true, но условий нет - enabled false", async () => {
    const { loadAutopilotFlag } = await import("@/lib/gallery-autopilot.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const flag = await loadAutopilotFlag(supabaseAdmin as never, "u1");
    expect(flag).toEqual({ available: true, enabled: false, unlocked: false, planOnly: false, autoPublish: false });
    expect(tables.rpc).toContain("autopilot_unlocked");
  });

  it("флаг true и условия есть - enabled true", async () => {
    unlocked.value = true;
    const { loadAutopilotFlag } = await import("@/lib/gallery-autopilot.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    expect((await loadAutopilotFlag(supabaseAdmin as never, "u1")).enabled).toBe(true);
  });

  it("нет строки профиля - выключен (раньше считался включённым)", async () => {
    unlocked.value = true;
    flagRow.value = null;
    const { loadAutopilotFlag } = await import("@/lib/gallery-autopilot.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    expect((await loadAutopilotFlag(supabaseAdmin as never, "u1")).enabled).toBe(false);
  });

  it("условия есть, но флаг выключен - выключен", async () => {
    unlocked.value = true;
    flagRow.value = { gallery_autopilot: false };
    const { loadAutopilotFlag } = await import("@/lib/gallery-autopilot.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    expect((await loadAutopilotFlag(supabaseAdmin as never, "u1")).enabled).toBe(false);
  });

  it("дозаправка воркером пропускает закрытый аккаунт и ничего не собирает и не ставит", async () => {
    const { refillAutopilotUser, placeAutopilotReadyOutputs } = await import("@/lib/autopilot-refill.server");
    const res = await refillAutopilotUser("u1");
    expect(res).toEqual({ userId: "u1", queued: 0, leftover: 0, placed: 0, scheduled: 0 });
    expect(await placeAutopilotReadyOutputs("u1")).toEqual({ enabled: false, placed: 0, scheduled: 0 });
    // Только чтение флага профиля: ни партий, ни слотов, ни публикаций.
    expect(new Set(tables.touched)).toEqual(new Set(["profiles"]));
  });

  it("серверная функция включения проверяет условия до записи", () => {
    const src = readFileSync("src/lib/gallery-autopilot.functions.ts", "utf8");
    expect(src.indexOf("loadAutopilotUnlocked")).toBeGreaterThan(-1);
    expect(src.indexOf("loadAutopilotUnlocked(context.supabase")).toBeLessThan(src.indexOf('rpc("set_profile_gallery_autopilot"'));
    expect(src).toMatch(/isAutopilotLockedError\(error\)/);
  });
});

function renderToggle(onToggle = vi.fn(), onOpen = vi.fn()) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopilotHeaderToggle
        state={{ enabled: true, available: true, waitingForPlan: false, locked: true, busy: false }}
        onToggle={onToggle}
        onOpen={onOpen}
        showLockedHint
      />
    </LangProvider>,
  );
  return { onToggle, onOpen };
}

describe("интерфейс: пока закрыт, тумблер выключен и недоступен", () => {
  it("тумблер в шапке: выключен, disabled, с подсказкой, клик ничего не включает", () => {
    const { onToggle } = renderToggle();
    const root = screen.getByTestId("autopilot-header-toggle");
    expect(root).toHaveAttribute("data-state", "locked");
    const sw = screen.getByRole("switch");
    expect(sw).not.toBeChecked();
    expect(sw).toBeDisabled();
    fireEvent.click(sw);
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByTestId("autopilot-locked-hint")).toHaveTextContent(AUTOPILOT_LOCKED_RU);
  });

  it("панель в профиле: выключен, disabled, подсказка вместо «кабинет работает сам»", () => {
    const onToggle = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopilotPanel
          state={{ enabled: true, available: true, tomorrowReady: 0, tomorrowNeeded: 3, shortage: false, locked: true }}
          onToggle={onToggle}
        />
      </LangProvider>,
    );
    const sw = screen.getAllByRole("switch")[0]!;
    expect(sw).not.toBeChecked();
    expect(sw).toBeDisabled();
    expect(screen.getByTestId("autopilot-locked-hint")).toHaveTextContent(AUTOPILOT_LOCKED_RU);
    expect(screen.queryByText(ru.backings.autopilotOn)).toBeNull();
    fireEvent.click(sw);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("тексты: на «ты», короткое тире, одинаковые в ru и en-словаре", () => {
    for (const text of [
      ru.backings.autopilotLockedHint,
      ru.backings.autopilotLockedLabel,
      ru.backings.autopilotShortLocked,
      ru.backings.autopilotLockedAria,
      ru.onboardingShell.autopilotHintLocked,
      AUTOPILOT_LOCKED_RU,
    ])
      expect(text).not.toMatch(/[—–]|\bвы\b|\bвам\b|\bваш/i);
    expect(ru.backings.autopilotLockedHint).toBe(AUTOPILOT_LOCKED_RU);
    expect(en.backings.autopilotLockedHint).toBeTruthy();
  });
});

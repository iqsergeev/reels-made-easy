import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  EMPTY_SALES_MEMORY,
  OKI_PRICE,
  SALES_FACTS_RU,
  SALES_INTERVAL_MS,
  SALES_SNOOZE_MS,
  canShowSales,
  hasSalesResult,
  isPlanQuestion,
  salesMade,
  markShown,
  parseSalesMemory,
  planFallbackText,
  salesDetails,
  salesFactsRu,
  salesLater,
  salesTeaser,
  salesTextOk,
  snoozeSales,
  type SalesContext,
  type SalesPoint,
} from "@/lib/oki-sales";
import { SUBSCRIPTION_PRICE } from "@/lib/plan";
import { appGuideRu } from "@/lib/cabinet-help";
import { OkiSalesCard } from "@/components/cabinet/OkiSalesCard";
import { LangProvider } from "@/lib/i18n";
import { DEMO_VIDEOS } from "@/lib/demo-limit";

vi.mock("@/lib/oki-sales.functions", () => ({ getOkiSalesContext: vi.fn() }));

const ctx: SalesContext = {
  known: true,
  userId: "u1",
  paid: false,
  hasProfile: true,
  summary: "Ты психолог и помогаешь тревожным людям высыпаться",
  pain: "я лежу до трёх ночи и кручу мысли",
  hook: "Я не спал три ночи подряд",
  scenarios: 5,
  reels: 0,
};
const T0 = 1_800_000_000_000;
const POINTS: SalesPoint[] = ["profile", "scenarios", "chat", "limit", "free-start"];

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("мягкая продажа OKI: факты", () => {
  it("цена в фактах та же, что в тарифе, и лимит демо совпадает с кодом", () => {
    expect(OKI_PRICE).toBe(SUBSCRIPTION_PRICE);
    expect(SALES_FACTS_RU.join(" ")).toContain(`до ${DEMO_VIDEOS} подложек`);
  });

  it("факты не обещают, что платная OKI общается глубже, и не называют память платной", () => {
    const facts = salesFactsRu();
    expect(facts).toMatch(/НЕ зависит: база знаний о тебе, профиль и сценарии/);
    expect(facts).toMatch(/База знаний о тебе, профиль и 5 сценариев бесплатны/);
  });

  it("правила мягкой продажи вшиты в системный промпт OKI", () => {
    const guide = appGuideRu();
    expect(guide).toContain("Правила мягкой продажи");
    expect(guide).toContain("Про платное сам не заговаривай");
    expect(guide).toContain("Никаких «купи»");
    expect(guide).toContain("только после того, как ты уже что-то реально сделал");
    expect(guide).not.toContain("необязательный раздел для подписчиков");
  });
});

describe("мягкая продажа OKI: тексты", () => {
  it.each(POINTS)("предложение «%s»: без давления, длинного тире и цены, на «ты»", (point) => {
    for (const c of [ctx, { ...ctx, summary: "", pain: "", hook: "" }]) {
      const text = salesTeaser(point, c, "ru");
      expect(salesTextOk(text)).toBe(true);
      expect(text).not.toMatch(/[—–]/);
      expect(text).not.toContain(OKI_PRICE);
      expect(text).not.toMatch(/\bвы\b|оформи/i);
      expect(text).toMatch(/\?$/);
      if (point !== "limit" && point !== "free-start") {
        expect(text).toContain("Смотри, что я");
        expect(text).toContain("Базовый");
      }
      if (point === "free-start") expect(text).toContain("Базовый");
    }
  });

  it("предложение ссылается на боль и итог профиля человека", () => {
    expect(salesTeaser("profile", ctx)).toContain(ctx.summary);
    expect(salesTeaser("profile", ctx)).toContain(ctx.pain);
    expect(salesTeaser("scenarios", ctx)).toContain(ctx.pain);
  });

  it("разбор после интереса: честно про бесплатное и платное, с ценой и хуком, без выдуманного", () => {
    const text = salesDetails(ctx);
    expect(text).toContain("Бесплатно: 5 подложек, 5 Яппингов и база знаний");
    expect(text.length).toBeLessThan(240);
    expect(text).toContain(OKI_PRICE);
    expect(text).toContain("4 990 ₽");
    expect(text).toContain(ctx.hook);
    expect(text).toMatch(/Яппинг/);
    expect(text).toMatch(/автоподложки/);
    expect(text).toMatch(/Полный доступ/);
    expect(text).toMatch(/автоподложки, автопилот и Яппинг.*нейросети и авторазмещение/);
    expect(text).toMatch(/5 подложек/);
    expect(text).not.toMatch(/тариф/i);
    expect(salesTextOk(text)).toBe(true);
    expect(text).not.toMatch(/[—–]/);
    expect(text).not.toMatch(/глубже|второй мозг/i);
    expect(salesLater()).toMatch(/Всё, что мы собрали, остаётся с тобой/);
  });

  it("запасной ответ про платную: платному не продаёт, бесплатному даёт ссылку на тариф", () => {
    expect(planFallbackText({ ...ctx, paid: true })).not.toContain("cabinet:subscription");
    const free = planFallbackText(ctx);
    expect(free).toContain("[Подписка](cabinet:subscription)");
    expect(free).toContain(ctx.pain);
    expect(salesTextOk(free)).toBe(true);
  });
});

describe("мягкая продажа OKI: защита от давления и вопрос про тариф", () => {
  it("давление, срочность и выдуманные обещания отсекаются", () => {
    for (const bad of [
      "Купи подписку прямо сейчас!",
      "Скидка только сегодня",
      "Не упусти шанс",
      "В платной мы будем общаться глубже",
      "Платная - это второй мозг для тебя",
      "Гарантирую, что заработаешь",
    ])
      expect(salesTextOk(bad), bad).toBe(false);
    expect(salesTextOk("Подписка открывает публикацию и автопилот.")).toBe(true);
  });

  it("isPlanQuestion ловит вопросы про платную версию и не ловит лишнего", () => {
    for (const q of ["А что в платной?", "Сколько стоит подписка", "что даёт подписка", "Чем отличается платная версия", "как получить платную", "какой у вас тариф", "а цена какая?"])
      expect(isPlanQuestion(q), q).toBe(true);
    for (const q of ["Как загрузить подложки?", "Сколько у меня подписчиков", "как подключить Instagram", "что выйдет завтра", "привет"])
      expect(isPlanQuestion(q), q).toBe(false);
  });
});

describe("мягкая продажа OKI: частота", () => {
  it("платным и с непроверенным тарифом не показываем никогда, даже при упоре в лимит", () => {
    for (const p of POINTS) {
      expect(canShowSales({ ...ctx, paid: true }, EMPTY_SALES_MEMORY, p, T0)).toBe(false);
      expect(canShowSales({ ...ctx, known: false }, EMPTY_SALES_MEMORY, p, T0)).toBe(false);
    }
  });

  it("не чаще раза в сутки", () => {
    expect(canShowSales(ctx, EMPTY_SALES_MEMORY, "profile", T0)).toBe(true);
    const mem = markShown(EMPTY_SALES_MEMORY, "profile", T0);
    expect(canShowSales(ctx, mem, "chat", T0 + SALES_INTERVAL_MS - 1)).toBe(false);
    expect(canShowSales(ctx, mem, "scenarios", T0 + SALES_INTERVAL_MS)).toBe(true);
  });

  it("после «Не сейчас» пауза несколько дней", () => {
    const mem = snoozeSales(markShown(EMPTY_SALES_MEMORY, "profile", T0), T0);
    expect(SALES_SNOOZE_MS).toBeGreaterThanOrEqual(3 * 24 * 3600 * 1000);
    expect(canShowSales(ctx, mem, "chat", T0 + SALES_INTERVAL_MS + 1)).toBe(false);
    expect(canShowSales(ctx, mem, "chat", T0 + SALES_SNOOZE_MS)).toBe(true);
  });

  it("упор в лимит - показываем, не тратя суточное окно; без профиля остальные точки молчат", () => {
    const mem = snoozeSales(markShown(EMPTY_SALES_MEMORY, "profile", T0), T0);
    expect(canShowSales(ctx, mem, "limit", T0 + 1000)).toBe(true);
    expect(markShown(EMPTY_SALES_MEMORY, "limit", T0).lastShownAt).toBe(0);
    expect(canShowSales({ ...ctx, hasProfile: false, scenarios: 0 }, EMPTY_SALES_MEMORY, "chat", T0)).toBe(false);
  });

  it("до первого результата OKI про платное молчит; первый результат - профиль, сценарии или ролик", () => {
    const empty = { ...ctx, hasProfile: false, scenarios: 0, reels: 0 };
    for (const p of ["profile", "scenarios", "chat"] as const) {
      expect(canShowSales(empty, EMPTY_SALES_MEMORY, p, T0)).toBe(false);
      expect(canShowSales({ ...empty, reels: 1 }, EMPTY_SALES_MEMORY, p, T0)).toBe(true);
      expect(canShowSales({ ...empty, scenarios: 5 }, EMPTY_SALES_MEMORY, p, T0)).toBe(true);
      expect(canShowSales({ ...empty, hasProfile: true }, EMPTY_SALES_MEMORY, p, T0)).toBe(true);
    }
    expect(hasSalesResult(empty)).toBe(false);
    expect(salesMade({ ...empty, hasProfile: true, scenarios: 5, reels: 2 })).toBe("собрал твой профиль и пишу по нему хуки, написал 5 сценариев и помог собрать первые ролики");
    expect(salesMade({ ...empty, scenarios: 2 })).toBe("написал 2 сценария");
  });

  it("повреждённая память - пустая", () => {
    expect(parseSalesMemory("{oops")).toEqual(EMPTY_SALES_MEMORY);
    expect(parseSalesMemory(null)).toEqual(EMPTY_SALES_MEMORY);
    expect(parseSalesMemory(JSON.stringify({ lastShownAt: "x", snoozeUntil: -5 }))).toEqual(EMPTY_SALES_MEMORY);
  });
});

function renderCard(c: SalesContext, point: SalesPoint = "profile", onOpen = vi.fn()) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OkiSalesCard point={point} initialContext={c} onOpenSubscription={onOpen} />
    </LangProvider>,
  );
  return onOpen;
}

describe("карточка OKI: путь человека", () => {
  it("предложение - «Расскажи подробнее» - разбор с кнопкой подписки; кнопки подписки до интереса нет", async () => {
    const onOpen = renderCard(ctx);
    await waitFor(() => expect(screen.getByTestId("oki-sales")).toBeTruthy());
    expect(screen.queryByTestId("oki-sales-open")).toBeNull();
    expect(screen.getByTestId("oki-sales-text").textContent).toContain(ctx.pain);
    fireEvent.click(screen.getByTestId("oki-sales-more"));
    expect(screen.getByTestId("oki-sales-text").textContent).toContain(OKI_PRICE);
    fireEvent.click(screen.getByTestId("oki-sales-open"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("«Не сейчас» прячет кнопки и запоминает паузу; при новом заходе карточки нет", async () => {
    renderCard(ctx);
    await waitFor(() => expect(screen.getByTestId("oki-sales")).toBeTruthy());
    fireEvent.click(screen.getByTestId("oki-sales-later"));
    expect(screen.getByTestId("oki-sales").getAttribute("data-phase")).toBe("later");
    expect(screen.queryByTestId("oki-sales-more")).toBeNull();
    const saved = parseSalesMemory(window.localStorage.getItem("xreels:oki-sales:u1"));
    expect(saved.snoozeUntil).toBeGreaterThan(Date.now() + 3 * 24 * 3600 * 1000);
    cleanup();
    renderCard(ctx);
    expect(screen.queryByTestId("oki-sales")).toBeNull();
  });

  it("пока OKI ничего не сделал, карточки нет", () => {
    renderCard({ ...ctx, hasProfile: false, scenarios: 0, reels: 0 }, "chat");
    expect(screen.queryByTestId("oki-sales")).toBeNull();
  });

  it("платному не показывается", () => {
    renderCard({ ...ctx, paid: true });
    expect(screen.queryByTestId("oki-sales")).toBeNull();
  });

  it("после показа в тот же день второй раз не появляется", async () => {
    renderCard(ctx, "profile");
    await waitFor(() => expect(screen.getByTestId("oki-sales")).toBeTruthy());
    cleanup();
    renderCard(ctx, "chat");
    expect(screen.queryByTestId("oki-sales")).toBeNull();
  });

  it("смена точки (профиль - сценарии) не прячет уже показанное предложение", async () => {
    const view = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <OkiSalesCard point="profile" initialContext={ctx} />
      </LangProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("oki-sales")).toBeTruthy());
    view.rerender(
      <LangProvider initialLang="ru" initialSource="saved">
        <OkiSalesCard point="scenarios" initialContext={ctx} />
      </LangProvider>,
    );
    const copy = screen.getByTestId("oki-sales-text").textContent;
    expect(copy).toMatch(/подлож/);
    expect(copy).toMatch(/Яппинг/);
  });
});

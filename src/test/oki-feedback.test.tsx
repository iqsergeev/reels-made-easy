import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  EMPTY_FEEDBACK_STATE,
  FEEDBACK_INTERVAL_MS,
  FEEDBACK_SECTIONS,
  FEEDBACK_POINTS,
  PENDING_ID,
  RATING_ONLY_ID,
  SECTION_LABEL_RU,
  buildFeedbackReport,
  canAskFeedback,
  cleanFeedbackText,
  csvCell,
  feedbackCsv,
  feedbackQuestion,
  lastVisitedSection,
  parseClassification,
  rememberVisitedSection,
  sectionForScreen,
  type ReportRow,
} from "@/lib/oki-feedback";
import { claimInitiative, resetInitiative } from "@/lib/oki-initiative";
import { OkiFeedbackCard } from "@/components/cabinet/OkiFeedbackCard";
import { LangProvider } from "@/lib/i18n";
import { parseAdminTab, ADMIN_TABS } from "@/lib/admin-panel";

const fns = vi.hoisted(() => ({
  getOkiFeedbackEligibility: vi.fn(),
  markOkiFeedbackShown: vi.fn(),
  pauseOkiFeedback: vi.fn(),
  submitOkiFeedback: vi.fn(),
  addOkiFeedbackDetails: vi.fn(),
}));
vi.mock("@/lib/oki-feedback.functions", () => fns);
vi.mock("@/components/cabinet/VoiceDictationButton", () => ({
  VoiceDictationButton: () => <button type="button" data-testid="voice-stub" />,
  cancelVoiceDictation: () => {},
}));

const T0 = 1_800_000_000_000;
const DAYMS = 24 * 60 * 60 * 1000;

beforeEach(() => {
  Object.values(fns).forEach((f) => f.mockReset());
  fns.markOkiFeedbackShown.mockResolvedValue({ ok: true });
  fns.pauseOkiFeedback.mockResolvedValue({ ok: true });
  fns.submitOkiFeedback.mockResolvedValue({ ok: true, id: "11111111-1111-4111-8111-111111111111" });
  fns.addOkiFeedbackDetails.mockResolvedValue({ ok: true });
  resetInitiative();
});
afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe("когда спрашивать", () => {
  it("до первого результата не спрашиваем", () => {
    expect(canAskFeedback(EMPTY_FEEDBACK_STATE, false, T0)).toBe(false);
    expect(canAskFeedback(EMPTY_FEEDBACK_STATE, true, T0)).toBe(true);
  });
  it("не чаще раза в несколько дней", () => {
    const asked = new Date(T0 - 2 * DAYMS).toISOString();
    expect(canAskFeedback({ ...EMPTY_FEEDBACK_STATE, lastAskedAt: asked }, true, T0)).toBe(false);
    const old = new Date(T0 - FEEDBACK_INTERVAL_MS - 1000).toISOString();
    expect(canAskFeedback({ ...EMPTY_FEEDBACK_STATE, lastAskedAt: old }, true, T0)).toBe(true);
  });
  it("«Не сейчас» - пауза, «Больше не спрашивай» - навсегда", () => {
    const until = new Date(T0 + 3 * DAYMS).toISOString();
    expect(canAskFeedback({ ...EMPTY_FEEDBACK_STATE, snoozedUntil: until }, true, T0)).toBe(false);
    expect(canAskFeedback({ ...EMPTY_FEEDBACK_STATE, snoozedUntil: until }, true, T0 + 4 * DAYMS)).toBe(true);
    expect(canAskFeedback({ ...EMPTY_FEEDBACK_STATE, optedOut: true }, true, T0 + 400 * DAYMS)).toBe(false);
  });
});

describe("тексты вопросов", () => {
  it("на «ты», без длинного тире, без сторонних сервисов, бренд xReels", () => {
    const all: string[] = [];
    for (const lang of ["ru", "en"] as const) {
      for (const p of FEEDBACK_POINTS) {
        const q = feedbackQuestion(p, lang);
        all.push(q.text, q.placeholder, q.detailsPrompt, q.thanks, ...q.chips.map((c) => c.label));
        const s = feedbackQuestion(p, lang, "studio");
        all.push(s.text, ...s.chips.map((c) => c.label));
      }
    }
    const joined = all.join("\n");
    expect(joined).not.toMatch(/[\u2012-\u2015\u2212]/);
    expect(joined).not.toMatch(/\bвы\b|\bвам\b|\bваш/i);
    expect(joined).not.toMatch(/zernio|openai|instagram|lovable|supabase/i);
    expect(joined).toMatch(/xReels/);
  });
  it("в «Чате» вопрос точечный по разделу, где человек только что был", () => {
    const q = feedbackQuestion("chat", "ru", "studio");
    expect(q.text).toContain("«Производство»");
    expect(q.section).toBe("studio");
    expect(feedbackQuestion("chat", "ru", null).text).toContain("xReels");
    expect(feedbackQuestion("chat", "ru", "chat").text).toContain("xReels");
  });
  it("у всех разделов есть название", () => {
    for (const s of FEEDBACK_SECTIONS) expect(SECTION_LABEL_RU[s]).toBeTruthy();
  });
  it("раздел по экрану кабинета", () => {
    expect(sectionForScreen("done")).toBe("studio");
    expect(sectionForScreen("calendar")).toBe("library");
    expect(sectionForScreen("chat")).toBeNull();
    expect(sectionForScreen("settings")).toBeNull();
  });
  it("последний раздел помнится недолго", () => {
    rememberVisitedSection("stats", T0);
    expect(lastVisitedSection(T0 + 60_000)).toBe("stats");
    expect(lastVisitedSection(T0 + 60 * 60_000)).toBeNull();
    rememberVisitedSection("chat", T0 + 70_000);
    expect(lastVisitedSection(T0 + 80_000)).toBe("stats");
  });
});

describe("очистка и разбор ответа ИИ", () => {
  it("убирает длинное тире и управляющие символы", () => {
    expect(cleanFeedbackText("Хочу \u2014 быстрее\u0007  пожалуйста")).toBe("Хочу - быстрее пожалуйста");
    expect(cleanFeedbackText(5)).toBe("");
    expect(cleanFeedbackText("a".repeat(2000)).length).toBe(1000);
  });
  const clusters = [{ id: "c1", section: "studio", title: "Долго собирается ролик" }];
  it("берёт существующий кластер и его раздел", () => {
    const r = parseClassification({ section: "chat", kind: "problem", cluster_id: "c1", title: "" }, clusters, "other");
    expect(r).toEqual({ section: "studio", kind: "problem", clusterId: "c1", title: "Долго собирается ролик" });
  });
  it("чужой cluster_id не принимает, создаёт новую тему", () => {
    const r = parseClassification({ section: "stats", kind: "wish", cluster_id: "zzz", title: "нужна выгрузка в Excel." }, clusters, "other");
    expect(r).toEqual({ section: "stats", kind: "wish", clusterId: null, title: "Нужна выгрузка в Excel" });
  });
  it("плохой раздел и тип заменяются, пустое название - отказ", () => {
    const r = parseClassification({ section: "hack", kind: "x", cluster_id: "", title: "Тема" }, [], "library");
    expect(r?.section).toBe("library");
    expect(r?.kind).toBe("other");
    expect(parseClassification({ section: "chat", kind: "wish", cluster_id: "", title: " " }, [], "chat")).toBeNull();
    expect(parseClassification(null, [], "chat")).toBeNull();
  });
});

const row = (n: number, over: Partial<ReportRow>): ReportRow => ({
  id: `r${n}`,
  person: 1,
  section: "studio",
  point: "reel",
  context: "После готового ролика",
  text: "",
  rating: null,
  choice: null,
  kind: null,
  clusterId: null,
  createdAt: `2026-12-0${(n % 9) + 1}T10:00:00.000Z`,
  ...over,
});

describe("сводка для владельца", () => {
  const clusters = [
    { id: "a", section: "studio", title: "Долго собирается ролик" },
    { id: "b", section: "studio", title: "Нет шаблонов" },
    { id: "c", section: "stats", title: "Нужна выгрузка" },
  ];
  const rows: ReportRow[] = [
    row(1, { clusterId: "a", text: "Ждал очень долго", rating: 2, person: 1 }),
    row(2, { clusterId: "a", text: "Собирается медленно", rating: 2, person: 2 }),
    row(3, { clusterId: "a", text: "Долго", rating: 1, person: 2 }),
    row(4, { clusterId: "b", text: "Нет шаблонов", rating: 3, person: 3 }),
    row(5, { clusterId: "c", text: "Хочу в Excel", section: "stats", person: 1 }),
    row(6, { rating: 5, choice: "Всё просто", person: 4 }),
    row(7, { text: "не разобран", person: 5 }),
  ];
  const report = buildFeedbackReport(rows, clusters);
  it("считает ответы, клиентов и оценку", () => {
    expect(report.total).toBe(7);
    expect(report.people).toBe(5);
    expect(report.avgRating).toBe(2.6);
  });
  it("разделы и темы по убыванию числа упоминаний, служебные темы в конце", () => {
    expect(report.sections.map((s) => s.id)).toEqual(["studio", "stats"]);
    const studio = report.sections[0]!;
    expect(studio.clusters.map((c) => [c.title, c.count])).toEqual([
      ["Долго собирается ролик", 3],
      ["Нет шаблонов", 1],
      ["Ещё не разобрано", 1],
      ["Только оценка, без слов", 1],
    ]);
    expect(studio.clusters[0]!.people).toBe(2);
    expect(studio.clusters[0]!.quotes.length).toBe(3);
    expect(studio.clusters.slice(-2).map((c) => c.id).sort()).toEqual([PENDING_ID, RATING_ONLY_ID].sort());
  });
  it("топ - только настоящие темы", () => {
    expect(report.top.map((c) => c.title)).toEqual(["Долго собирается ролик", "Нет шаблонов", "Нужна выгрузка"]);
  });
  it("CSV: BOM, заголовок, формулы обезврежены, без id и почт", () => {
    const csv = feedbackCsv([row(1, { clusterId: "a", text: "=HYPERLINK(\"x\")", rating: 2, person: 7 })], clusters);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"Дата","Раздел","Тема"');
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv).toContain('"Долго собирается ролик"');
    expect(csv).toContain('"№7"');
    expect(csv).not.toContain("r1");
    expect(csvCell("a\"b")).toBe('"a""b"');
  });
  it("пустая выборка", () => {
    const e = buildFeedbackReport([], []);
    expect(e).toEqual({ total: 0, people: 0, avgRating: null, sections: [], top: [] });
  });
});

describe("одна инициатива OKI за сессию", () => {
  it("кто первый занял, тот и показывается; свой вид можно повторно", () => {
    expect(claimInitiative("u1", "feedback")).toBe(true);
    expect(claimInitiative("u1", "sales")).toBe(false);
    expect(claimInitiative("u1", "feedback")).toBe(true);
    expect(claimInitiative("u2", "sales")).toBe(true);
  });
  it("страница обратной связи есть среди вкладок админки, остальные не ломаются", () => {
    expect(ADMIN_TABS).toContain("feedback");
    expect(parseAdminTab("feedback")).toBe("feedback");
    expect(parseAdminTab("agents")).toBe("agents");
    expect(parseAdminTab("nope")).toBe("scenario");
  });
});

function card(props: Partial<React.ComponentProps<typeof OkiFeedbackCard>> = {}) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OkiFeedbackCard point="reel" initialEligible={{ show: true, userId: "u1" }} yieldMs={0} {...props} />
    </LangProvider>,
  );
}

describe("карточка OKI с вопросом", () => {
  it("не показывается, если сервер сказал «рано»", async () => {
    card({ initialEligible: { show: false, userId: "u1" } });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByTestId("oki-feedback")).toBeNull();
    expect(fns.markOkiFeedbackShown).not.toHaveBeenCalled();
  });

  it("показывается с кнопками, быстрый ответ сохраняется, потом пара слов дописывается", async () => {
    card();
    await screen.findByTestId("oki-feedback");
    expect(fns.markOkiFeedbackShown).toHaveBeenCalledTimes(1);
    expect(screen.getAllByTestId("oki-feedback-chip").length).toBeGreaterThanOrEqual(3);
    fireEvent.click(screen.getByText("Долго ждать"));
    await waitFor(() => expect(fns.submitOkiFeedback).toHaveBeenCalledTimes(1));
    expect(fns.submitOkiFeedback.mock.calls[0]![0].data).toMatchObject({ point: "reel", section: "studio", rating: 2, choice: "Долго ждать" });
    const input = await screen.findByTestId("oki-feedback-input");
    expect(screen.getByTestId("voice-stub")).toBeTruthy();
    fireEvent.change(input, { target: { value: "Ждал 10 минут" } });
    fireEvent.click(screen.getByTestId("oki-feedback-send"));
    await waitFor(() => expect(fns.addOkiFeedbackDetails).toHaveBeenCalledTimes(1));
    expect(fns.addOkiFeedbackDetails.mock.calls[0]![0].data.text).toBe("Ждал 10 минут");
    await waitFor(() => expect(screen.getByTestId("oki-feedback").getAttribute("data-phase")).toBe("thanks"));
  });

  it("«Написать своё» отправляет текст без кнопки", async () => {
    card({ point: "chat", section: "stats" });
    await screen.findByTestId("oki-feedback");
    expect(screen.getByTestId("oki-feedback-text").textContent).toContain("«Статистика»");
    fireEvent.click(screen.getByTestId("oki-feedback-own"));
    fireEvent.change(await screen.findByTestId("oki-feedback-input"), { target: { value: "Нужна выгрузка" } });
    fireEvent.click(screen.getByTestId("oki-feedback-send"));
    await waitFor(() => expect(fns.submitOkiFeedback).toHaveBeenCalledTimes(1));
    expect(fns.submitOkiFeedback.mock.calls[0]![0].data).toMatchObject({ point: "chat", section: "stats", text: "Нужна выгрузка" });
  });

  it("«Не сейчас» и «Больше не спрашивай» идут на сервер", async () => {
    const a = card();
    await screen.findByTestId("oki-feedback");
    fireEvent.click(screen.getByTestId("oki-feedback-later"));
    await waitFor(() => expect(fns.pauseOkiFeedback).toHaveBeenCalledWith({ data: { forever: false } }));
    a.unmount();
    resetInitiative();
    card();
    await screen.findByTestId("oki-feedback");
    fireEvent.click(screen.getByTestId("oki-feedback-never"));
    await waitFor(() => expect(fns.pauseOkiFeedback).toHaveBeenCalledWith({ data: { forever: true } }));
  });

  it("если инициативу уже занял рассказ про платное, вопрос молчит", async () => {
    claimInitiative("u1", "sales");
    card();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByTestId("oki-feedback")).toBeNull();
    expect(fns.markOkiFeedbackShown).not.toHaveBeenCalled();
  });
});

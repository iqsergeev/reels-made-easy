import { describe, expect, it, vi } from "vitest";
import { formatPublicInstagramAudit, publicAuditMemoryText } from "./oki-public-audit";
import { answerHelp } from "./cabinet-help.functions";

vi.mock("@/lib/oki-gate.server", () => ({ checkOkiAccess: vi.fn().mockResolvedValue("not_configured") }));
vi.mock("./oki-public-audit.server", () => ({
  runPublicInstagramAudit: vi.fn(async () => ({
    results: [{ kind: "instagram", handle: "dmitriy_telenkov", url: "https://www.instagram.com/dmitriy_telenkov/", ok: true, title: "Dmitriy (@dmitriy_telenkov)" }],
    summary: {
      topic: "Экспертный блог",
      tone: "спокойно, на ты",
      audience: "предприниматели",
      points: [{ kind: "plus", text: "В шапке понятно, кто автор." }],
    },
  })),
}));

const IG_URL = "https://www.instagram.com/dmitriy_telenkov?dmpr=share&utm_source=qr";

describe("public Instagram audit", () => {
  it("formats a Russian public breakdown and keeps connect optional", () => {
    const answer = formatPublicInstagramAudit("dmitriy_telenkov", "ru", {
      results: [{ kind: "instagram", handle: "dmitriy_telenkov", url: "https://www.instagram.com/dmitriy_telenkov/", ok: true, title: "Dmitriy (@dmitriy_telenkov)" }],
      summary: {
        topic: "Экспертный блог",
        tone: "спокойно",
        audience: "предприниматели",
        points: [{ kind: "plus", text: "В шапке понятно, кто автор." }],
      },
    });
    expect(answer.text).toMatch(/открытым данным/);
    expect(answer.text).toMatch(/Что из этого ближе/);
    expect(answer.observations?.length).toBeGreaterThanOrEqual(2);
    expect(answer.observations?.length).toBeLessThanOrEqual(3);
    expect(answer.text).toMatch(/не обязательно/);
    expect(answer.text).not.toMatch(/Got @|To run the full analysis|[—–]/);
    expect(answer.cta).toBe("connect_account");
  });

  it("asks for bio when the public page cannot be read", () => {
    const answer = formatPublicInstagramAudit("closed.profile", "ru", {
      results: [{ kind: "instagram", handle: "closed.profile", url: "https://www.instagram.com/closed.profile/", ok: false, reason: "blocked" }],
      summary: null,
    });
    expect(answer.text).toMatch(/Пришли текст шапки/);
    expect(answer.text).toMatch(/не обязательно/);
    expect(answer.cta).toBe("connect_account");
  });

  it("keeps Russian for a bare Instagram URL when the UI locale is Russian", async () => {
    const res = await answerHelp(
      { question: IG_URL, context: { section: "chat", lang: "ru" } },
      "synthetic-user",
    );
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") throw new Error("expected text");
    expect(res.answer.text).toMatch(/Глянул @dmitriy_telenkov/);
    expect(res.answer.text).not.toMatch(/Got @|To run the full analysis|connect this Instagram/);
    expect(res.answer.cta).toBe("connect_account");
  });

  it("разбирает ссылку по открытым данным, даже если Instagram уже подключён", async () => {
    const res = await answerHelp(
      {
        question: "@dmitriy_telenkov",
        context: { section: "chat", lang: "ru", chatAccount: { platform: "instagram", username: "other.account" } },
      },
      "synthetic-user",
    );
    expect(res.ok).toBe(true);
    if (!res.ok || res.answer.kind !== "text") throw new Error("expected text");
    expect(res.answer.text).toMatch(/Глянул @dmitriy_telenkov/);
    expect(res.answer.text).not.toMatch(/API-ключ|Зарегистрируйся/);
  });

  it("для памяти берёт только прочитанные открытые данные", () => {
    const text = publicAuditMemoryText("dmitriy_telenkov", "ru", {
      results: [{ kind: "instagram", handle: "dmitriy_telenkov", url: "https://www.instagram.com/dmitriy_telenkov/", ok: true, title: "Dmitriy (@dmitriy_telenkov)" }],
      summary: { topic: "Экспертный блог", tone: "спокойно", audience: "предприниматели", points: [] },
    });
    expect(text).toMatch(/Глянул @dmitriy_telenkov/);
    expect(text).toMatch(/Экспертный блог/);
    expect(text).not.toMatch(/Подключать аккаунт не обязательно/);
    expect(publicAuditMemoryText("closed.profile", "ru", {
      results: [{ kind: "instagram", handle: "closed.profile", url: "https://www.instagram.com/closed.profile/", ok: false, reason: "blocked" }],
      summary: null,
    })).toBe("");
  });
});

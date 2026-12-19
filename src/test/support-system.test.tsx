import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { access_token: "a.b.c" } },
      })),
    },
  },
}));

import {
  SUPPORT_START_REPLY,
  parseSupportClassification,
  sanitizeSupportText,
} from "@/lib/support";
import {
  escalateBugWebhook,
  signBugWebhookHeader,
  verifyTelegramSecretToken,
} from "@/lib/support.server";
import { SupportChatSheet } from "@/components/cabinet/SupportChatSheet";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkTsFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry) && !full.endsWith("support-system.test.tsx")) {
      out.push(full);
    }
  }
  return out;
}

describe("support HMAC webhook signature & telegram secret", () => {
  it("computes X-XReels-Signature as t=<ts>,v1=<hex_hmac_sha256(secret, t + '.' + rawBody)>", () => {
    const secret = "test_secret_key_123";
    const body = JSON.stringify({ summary: "Ошибка рендера", severity: "high" });
    const ts = 1766123456;
    const header = signBugWebhookHeader(secret, body, ts);
    const expectedHex = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
    expect(header).toBe(`t=${ts},v1=${expectedHex}`);
  });

  it("verifies Telegram secret token in constant time", () => {
    expect(verifyTelegramSecretToken("abc123", "abc123")).toBe(true);
    expect(verifyTelegramSecretToken("abc124", "abc123")).toBe(false);
    expect(verifyTelegramSecretToken("short", "much_longer")).toBe(false);
    expect(verifyTelegramSecretToken("", "abc123")).toBe(false);
    expect(verifyTelegramSecretToken(null, "abc123")).toBe(false);
  });

  it("escalateBugWebhook sends signed POST and does not throw on failure", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const okFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;

    const ok = await escalateBugWebhook(
      {
        ticketId: "t-1",
        source: "cabinet",
        userId: "u-1",
        telegramChatId: null,
        telegramUsername: null,
        severity: "high",
        summary: "Не грузится видео",
        userMessage: "Ошибка 500 при загрузке ролика",
        assistantReply: "Передал команде",
        createdAt: "2026-12-19T07:00:00Z",
      },
      { url: "https://example.test/hook", secret: "wh_sec", fetchImpl: okFetch },
    );
    expect(ok).toBe(true);
    expect(calls).toHaveLength(1);
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers["X-XReels-Signature"]).toMatch(/^t=\d+,v1=[a-f0-9]{64}$/);

    const failFetch = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    const failed = await escalateBugWebhook(
      {
        ticketId: null,
        source: "telegram",
        userId: null,
        telegramChatId: 123,
        telegramUsername: "tester",
        severity: "medium",
        summary: "Сбой",
        userMessage: "Сбой",
        assistantReply: "Ответ",
        createdAt: "2026-12-19T07:00:00Z",
      },
      { url: "https://example.test/hook", secret: "wh_sec", fetchImpl: failFetch },
    );
    expect(failed).toBe(false);
  });
});

describe("support classifier parser & copy rules", () => {
  it("parses structured bug classification and forces kind=bug when isObjectiveBug=true", () => {
    const res = parseSupportClassification(
      JSON.stringify({
        kind: "question",
        isObjectiveBug: true,
        severity: "high",
        summary: "Ошибка оплаты — не открылся доступ",
        reply: "Вижу проблему — передал команде на исправление!",
      }),
    );
    expect(res.kind).toBe("bug");
    expect(res.isObjectiveBug).toBe(true);
    expect(res.severity).toBe("high");
    expect(res.summary).not.toContain("—");
    expect(res.reply).not.toContain("—");
  });

  it("keeps isObjectiveBug=false for regular questions and strips third-party names", () => {
    const res = parseSupportClassification(
      JSON.stringify({
        kind: "question",
        isObjectiveBug: false,
        severity: "low",
        summary: "Где кнопка создания карусели",
        reply: "Открой раздел «Студия» — вкладка «Контент-завод». OpenAI и Zernio тут не при чём.",
      }),
    );
    expect(res.kind).toBe("question");
    expect(res.isObjectiveBug).toBe(false);
    expect(res.reply).not.toMatch(/OpenAI|Zernio|Grok|—/i);
  });

  it("sanitizes dashes and third-party names", () => {
    expect(sanitizeSupportText("Привет — это Grok и Zernio")).toBe("Привет - это xReels и xReels");
    expect(SUPPORT_START_REPLY).not.toContain("—");
  });

  it("has zero references to trygrowing_support anywhere in src/", () => {
    const root = join(__dirname, "..");
    const files = walkTsFiles(root);
    const hits: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      if (/trygrowing_support/i.test(text)) hits.push(f);
    }
    expect(hits).toEqual([]);
  });
});

describe("SupportChatSheet UI", () => {
  it("renders quick chips, telegram button to @xReels_support_bot, and escalated badge", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SupportChatSheet
          open
          onClose={() => undefined}
          initialMessages={[
            {
              id: "m1",
              role: "user",
              kind: "bug",
              content: "При экспорте карусели вылетает ошибка 500",
              isObjectiveBug: true,
              escalated: true,
              createdAt: "2026-12-19T07:00:00Z",
            },
            {
              id: "m2",
              role: "assistant",
              kind: "bug",
              content: "Понял тебя - это технический сбой, уже передал команде на исправление!",
              isObjectiveBug: true,
              escalated: true,
              createdAt: "2026-12-19T07:00:01Z",
            },
          ]}
        />
      </LangProvider>,
    );

    expect(screen.getByTestId("support-chip-question")).toHaveTextContent("Задать вопрос");
    expect(screen.getByTestId("support-chip-feedback")).toHaveTextContent("Оставить отзыв");
    expect(screen.getByTestId("support-chip-bug")).toHaveTextContent("Сообщить о баге");
    expect(screen.getByTestId("support-escalated-badge")).toHaveTextContent("Передано команде");
    const tgLink = screen.getByTestId("support-chat-telegram-link");
    expect(tgLink).toHaveAttribute("href", "https://t.me/xReels_support_bot");

    // Verify no purple or yellow colors in SupportChatSheet.tsx
    const sheetSrc = readFileSync(join(__dirname, "../components/cabinet/SupportChatSheet.tsx"), "utf8");
    expect(sheetSrc).not.toMatch(/purple|violet|indigo|fuchsia|yellow|amber|emerald|green|teal|lime/i);
  });

  it("sends a message to POST /api/support/messages and renders the AI reply", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          userMessage: {
            id: "u1",
            role: "user",
            kind: "question",
            content: "Где найти шаблоны каруселей?",
            isObjectiveBug: false,
            escalated: false,
            createdAt: "2026-12-19T07:01:00Z",
          },
          assistantMessage: {
            id: "a1",
            role: "assistant",
            kind: "question",
            content: "Открой «Студия» -> «Контент-завод» - там есть витрина каруселей.",
            isObjectiveBug: false,
            escalated: false,
            createdAt: "2026-12-19T07:01:01Z",
          },
          escalated: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SupportChatSheet open onClose={() => undefined} initialMessages={[]} />
      </LangProvider>,
    );

    fireEvent.change(screen.getByTestId("support-chat-input"), {
      target: { value: "Где найти шаблоны каруселей?" },
    });
    fireEvent.click(screen.getByTestId("support-chat-send"));

    await waitFor(() =>
      expect(screen.getByText(/Открой «Студия»/)).toBeInTheDocument(),
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/support/messages",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("imports SupportChatSheet statically in cabinet.tsx so opening support never triggers a lazy chunk 404 reload", () => {
    const cabinetSrc = readFileSync(
      join(__dirname, "../routes/_authenticated/cabinet.tsx"),
      "utf8",
    );
    expect(cabinetSrc).toContain(
      'import { SupportChatSheet } from "@/components/cabinet/SupportChatSheet"',
    );
    expect(cabinetSrc).not.toMatch(
      /lazyNamed\s*\(\s*\(\)\s*=>\s*import\([^)]*SupportChatSheet/,
    );
    expect(cabinetSrc).not.toMatch(/import\([^)]*SupportChatSheet/);
  });

  it("stays open without crashing when GET /api/support/messages fails", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("network down"));

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SupportChatSheet open onClose={() => undefined} />
      </LangProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("support-chat-sheet")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("support-chat-input")).toBeInTheDocument();
  });
});

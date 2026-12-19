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
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_START_REPLY,
  formatTicketNumber,
  normalizeSupportCategory,
  normalizeTicketStatus,
  parseSupportClassification,
  sanitizeSupportAttachments,
  sanitizeSupportText,
  validateSupportAttachmentMeta,
} from "@/lib/support";
import {
  detectImageMimeFromBytes,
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

describe("support HMAC webhook signature, attachments payload & telegram secret", () => {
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

  it("escalateBugWebhook sends signed POST with full ticket context & attachments", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const okFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response("ok", { status: 200 });
    }) as unknown as typeof fetch;

    const ok = await escalateBugWebhook(
      {
        event: "objective_bug",
        ticketId: "t-1",
        ticketNumber: 104,
        status: "in_progress",
        category: "bug",
        source: "cabinet",
        userId: "u-1",
        userEmail: "user@example.test",
        telegramChatId: null,
        telegramUsername: null,
        severity: "high",
        summary: "Не грузится видео",
        userMessage: "Ошибка 500 при загрузке ролика",
        assistantReply: "Передал команде",
        attachments: [
          {
            id: "att-1",
            url: "https://storage.example.test/signed/screen.png",
            name: "screen.png",
            mimeType: "image/png",
            sizeBytes: 42000,
          },
        ],
        history: [{ role: "user", content: "Привет", attachmentsCount: 0 }],
        page: "/cabinet?section=content-factory",
        appVersion: "1.548",
        createdAt: "2026-12-19T07:00:00Z",
      },
      { url: "https://example.test/hook", secret: "wh_sec", fetchImpl: okFetch },
    );
    expect(ok).toBe(true);
    expect(calls).toHaveLength(1);
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers["X-XReels-Signature"]).toMatch(/^t=\d+,v1=[a-f0-9]{64}$/);

    const sentBody = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>;
    expect(sentBody["ticketNumber"]).toBe(104);
    expect(sentBody["status"]).toBe("in_progress");
    expect(sentBody["category"]).toBe("bug");
    expect(sentBody["userEmail"]).toBe("user@example.test");
    expect(sentBody["attachments"]).toHaveLength(1);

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

describe("support attachments validation, magic bytes & ticket helpers", () => {
  it("validates allowed MIME types and 5 MB size limit", () => {
    expect(validateSupportAttachmentMeta({ mimeType: "image/png", sizeBytes: 1024 })).toEqual({ ok: true });
    expect(validateSupportAttachmentMeta({ mimeType: "image/jpeg", sizeBytes: 2048 })).toEqual({ ok: true });
    expect(validateSupportAttachmentMeta({ mimeType: "image/webp", sizeBytes: 4096 })).toEqual({ ok: true });
    expect(validateSupportAttachmentMeta({ mimeType: "image/svg+xml", sizeBytes: 100 })).toEqual({
      ok: false,
      error: "invalid_type",
    });
    expect(validateSupportAttachmentMeta({ mimeType: "image/png", sizeBytes: 0 })).toEqual({
      ok: false,
      error: "empty_file",
    });
    expect(
      validateSupportAttachmentMeta({ mimeType: "image/png", sizeBytes: SUPPORT_ATTACHMENT_MAX_BYTES + 1 }),
    ).toEqual({
      ok: false,
      error: "too_large",
    });
  });

  it("detects PNG, JPEG, WebP magic bytes and rejects non-images", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    const txt = new TextEncoder().encode("<html>not an image</html>");

    expect(detectImageMimeFromBytes(png)).toBe("image/png");
    expect(detectImageMimeFromBytes(jpg)).toBe("image/jpeg");
    expect(detectImageMimeFromBytes(webp)).toBe("image/webp");
    expect(detectImageMimeFromBytes(txt)).toBeNull();
  });

  it("sanitizes attachments list: max 3 items and blocks unsafe URLs", () => {
    const clean = sanitizeSupportAttachments([
      { id: "1", url: "https://cdn.example.test/1.png", name: "1.png", mimeType: "image/png", sizeBytes: 100 },
      { id: "bad", url: "javascript:alert(1)", name: "xss.png", mimeType: "image/png", sizeBytes: 100 },
      { id: "2", url: "https://cdn.example.test/2.jpg", name: "2.jpg", mimeType: "image/jpeg", sizeBytes: 200 },
      { id: "3", url: "https://cdn.example.test/3.webp", name: "3.webp", mimeType: "image/webp", sizeBytes: 300 },
      { id: "4", url: "https://cdn.example.test/4.png", name: "4.png", mimeType: "image/png", sizeBytes: 400 },
    ]);
    expect(clean.map((a) => a.id)).toEqual(["1", "2", "3"]);
  });

  it("normalizes ticket statuses, categories and formats ticket numbers", () => {
    expect(formatTicketNumber(101)).toBe("#101");
    expect(formatTicketNumber(null)).toBe("#---");
    expect(normalizeTicketStatus("open")).toBe("new");
    expect(normalizeTicketStatus("escalated")).toBe("in_progress");
    expect(normalizeTicketStatus("resolved")).toBe("resolved");
    expect(normalizeTicketStatus("closed")).toBe("closed");
    expect(normalizeSupportCategory("feedback")).toBe("suggestion");
    expect(normalizeSupportCategory("bug")).toBe("bug");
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
        reply: "Открой раздел «Контент-завод». OpenAI и Zernio тут не при чём.",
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

describe("SupportChatSheet UI (tickets + screenshots + monochrome)", () => {
  it("renders tickets list with numbers, categories, statuses and uses strict monochrome tokens", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SupportChatSheet
          open
          onClose={() => undefined}
          initialView="tickets"
          initialTickets={[
            {
              id: "tk-104",
              ticketNumber: 104,
              kind: "bug",
              status: "in_progress",
              severity: "high",
              summary: "При экспорте карусели вылетает ошибка 500",
              isObjectiveBug: true,
              messageCount: 2,
              attachmentCount: 1,
              lastMessagePreview: "Передал команде на исправление",
              createdAt: "2026-12-19T07:00:00Z",
              updatedAt: "2026-12-19T07:05:00Z",
            },
            {
              id: "tk-103",
              ticketNumber: 103,
              kind: "suggestion",
              status: "resolved",
              severity: "low",
              summary: "Добавить экспорт медиаплана на неделю",
              isObjectiveBug: false,
              messageCount: 3,
              attachmentCount: 0,
              lastMessagePreview: "Готово!",
              createdAt: "2026-12-18T18:00:00Z",
              updatedAt: "2026-12-19T06:00:00Z",
            },
          ]}
        />
      </LangProvider>,
    );

    expect(screen.getByTestId("support-tab-tickets")).toHaveTextContent("Мои тикеты");
    expect(screen.getByTestId("support-tab-new")).toHaveTextContent("Новый тикет");
    expect(screen.getByTestId("support-ticket-row-tk-104")).toHaveTextContent("#104");
    expect(screen.getByTestId("support-ticket-row-tk-104")).toHaveTextContent("Баг");
    expect(screen.getByTestId("support-ticket-row-tk-104")).toHaveTextContent("В работе");
    expect(screen.getByTestId("support-ticket-row-tk-103")).toHaveTextContent("#103");
    expect(screen.getByTestId("support-ticket-row-tk-103")).toHaveTextContent("Предложение");
    expect(screen.getByTestId("support-ticket-row-tk-103")).toHaveTextContent("Решён");

    const tgLink = screen.getByTestId("support-chat-telegram-link");
    expect(tgLink).toHaveAttribute("href", "https://t.me/xReels_support_bot");

    // Verify strict monochrome: zero non-monochrome Tailwind colors and zero hardcoded hexes
    const sheetSrc = readFileSync(
      join(__dirname, "../components/cabinet/SupportChatSheet.tsx"),
      "utf8",
    );
    expect(sheetSrc).not.toMatch(/purple|violet|indigo|fuchsia|yellow|amber|emerald|green|teal|lime|orange|cyan|pink|rose|blue/i);
    expect(sheetSrc).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });

  it("uploads a screenshot, shows preview, sends ticket with attachment and opens lightbox", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            attachment: {
              id: "att-105",
              url: "https://storage.example.test/signed/bug.png",
              storagePath: "u1/support/bug.png",
              name: "bug.png",
              mimeType: "image/png",
              sizeBytes: 1234,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            ticketId: "tk-105",
            ticketNumber: 105,
            ticketStatus: "in_progress",
            ticket: {
              id: "tk-105",
              ticketNumber: 105,
              kind: "bug",
              status: "in_progress",
              severity: "high",
              summary: "Не грузится превью",
              isObjectiveBug: true,
              messageCount: 2,
              attachmentCount: 1,
              lastMessagePreview: "Тикет #105 передан команде",
              createdAt: "2026-12-19T07:10:00Z",
              updatedAt: "2026-12-19T07:10:01Z",
            },
            userMessage: {
              id: "u1",
              ticketId: "tk-105",
              role: "user",
              kind: "bug",
              content: "Не грузится превью на мобилке",
              isObjectiveBug: true,
              escalated: true,
              attachments: [
                {
                  id: "att-105",
                  url: "https://storage.example.test/signed/bug.png",
                  name: "bug.png",
                  mimeType: "image/png",
                  sizeBytes: 1234,
                },
              ],
              createdAt: "2026-12-19T07:10:00Z",
            },
            assistantMessage: {
              id: "a1",
              ticketId: "tk-105",
              role: "assistant",
              kind: "bug",
              content: "Понял тебя - тикет #105 уже передан команде со скриншотом!",
              isObjectiveBug: true,
              escalated: true,
              createdAt: "2026-12-19T07:10:01Z",
            },
            escalated: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SupportChatSheet open onClose={() => undefined} initialView="new" initialMessages={[]} />
      </LangProvider>,
    );

    expect(screen.getByTestId("support-chip-bug")).toHaveTextContent("Баг");
    expect(screen.getByTestId("support-chip-question")).toHaveTextContent("Вопрос");
    expect(screen.getByTestId("support-chip-suggestion")).toHaveTextContent("Предложение");

    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])], "bug.png", {
      type: "image/png",
    });
    fireEvent.change(screen.getByTestId("support-file-input"), {
      target: { files: [file] },
    });

    await waitFor(() => expect(screen.getByTestId("support-pending-attachments")).toBeInTheDocument());

    fireEvent.change(screen.getByTestId("support-chat-input"), {
      target: { value: "Не грузится превью на мобилке" },
    });
    fireEvent.click(screen.getByTestId("support-chat-send"));

    await waitFor(() =>
      expect(screen.getByTestId("support-active-ticket-number")).toHaveTextContent("#105"),
    );
    expect(screen.getByTestId("support-active-ticket-status")).toHaveTextContent("В работе");
    expect(screen.getByTestId("support-escalated-badge")).toHaveTextContent("Передано команде");

    const thumb = screen.getByTestId("support-message-attachment");
    fireEvent.click(thumb);
    expect(screen.getByTestId("support-lightbox")).toBeInTheDocument();

    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/support/upload",
      expect.objectContaining({ method: "POST" }),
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

  it("stays open without crashing when GET /api/support/tickets fails", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("network down"));

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SupportChatSheet open onClose={() => undefined} />
      </LangProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("support-chat-sheet")).toBeInTheDocument(),
    );
    expect(screen.getByTestId("support-tickets-list")).toBeInTheDocument();
  });
});

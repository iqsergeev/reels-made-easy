import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { parseChatBlocks, ChatMarkdown } from "@/lib/chat-markdown";
import { checkChatAttachment, normalizeContentLink } from "@/lib/chat-attachments";

describe("разметка ответа в чате", () => {
  it("абзацы, списки, нумерованные списки и блок кода", () => {
    const blocks = parseChatBlocks("Привет.\n\n- один\n- два\n\n1. первый\n2. второй\n\n```\nкод\n```");
    expect(blocks.map((b) => b.type)).toEqual(["p", "ul", "ol", "code"]);
  });

  it("жирный, inline-code и ссылка на раздел", () => {
    const { container } = render(
      <ChatMarkdown text={"**Важно**: открой `Цех` и [Цех](cabinet:studio)"} onOpen={() => {}} />,
    );
    expect(container.querySelector("strong")?.textContent).toBe("Важно");
    expect(container.querySelector("code")?.textContent).toBe("Цех");
    expect(container.querySelector('[data-testid="chat-section-link"]')).toBeTruthy();
  });

  it("обычный текст без разметки остаётся текстом", () => {
    const { container } = render(<ChatMarkdown text="Просто ответ." />);
    expect(container.textContent).toBe("Просто ответ.");
  });
});

describe("вложения чата", () => {
  const MB = 1024 * 1024;
  it("проверка формата и размера", () => {
    expect(checkChatAttachment("file", { name: "a.pdf", size: MB, type: "application/pdf" })).toBeNull();
    expect(checkChatAttachment("file", { name: "a.pdf", size: 6 * MB, type: "application/pdf" })).toBe("size");
    expect(checkChatAttachment("file", { name: "a.exe", size: 10, type: "application/x-msdownload" })).toBe("type");
    expect(checkChatAttachment("video", { name: "v.mov", size: 150 * MB, type: "video/quicktime" })).toBeNull();
    expect(checkChatAttachment("video", { name: "v.mp4", size: 250 * MB, type: "video/mp4" })).toBe("size");
    expect(checkChatAttachment("image", { name: "p.png", size: MB, type: "image/png" })).toBeNull();
  });

  it("ссылка на контент", () => {
    expect(normalizeContentLink("instagram.com/x")).toBe("https://instagram.com/x");
    expect(normalizeContentLink("https://www.tiktok.com/@a")).toBe("https://www.tiktok.com/@a");
    expect(normalizeContentLink("не ссылка")).toBeNull();
  });
});

describe("строки вложений в сообщении", () => {
  it("отделяет вложения со ссылкой и видом, текст остаётся", async () => {
    const { attachmentLine, splitChatAttachments } = await import("@/lib/chat-attachments");
    const l1 = attachmentLine({ name: "фото.jpg", kind: "image", url: "https://s.example/a/фото.jpg?token=abc" }, (n) => `Вложение: ${n}`);
    const l2 = attachmentLine({ name: "doc.pdf", kind: "file", url: "https://s.example/a/doc.pdf?token=x" }, (n) => `Вложение: ${n}`);
    expect(l1).toBe("Вложение: фото.jpg [image]: https://s.example/a/фото.jpg?token=abc");
    const r = splitChatAttachments(`Посмотри\n${l1}\n${l2}\nВложение: old.png: https://s.example/old.png?token=1`);
    expect(r.text).toBe("Посмотри");
    expect(r.attachments.map((a) => [a.name, a.kind])).toEqual([
      ["фото.jpg", "image"],
      ["doc.pdf", "file"],
      ["old.png", "image"],
    ]);
  });
});

import { Fragment, type ReactNode } from "react";
import { splitChatSectionLinks, type ChatSectionId } from "@/lib/cabinet-chat-links";

/**
 * Лёгкая разметка ответа помощника в «Чате»: абзацы, **жирный**, `код`, списки «- » и «1. »,
 * блоки ```кода```. Ссылки на разделы [Название](cabinet:id) работают как раньше.
 * Без markdown текст выглядит как обычный текст с переносами строк.
 */

type Block =
  | { type: "p"; lines: string[] }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[]; start: number }
  | { type: "code"; text: string };

const UL_RE = /^\s*[-*•]\s+(.*)$/;
const OL_RE = /^\s*(\d+)[.)]\s+(.*)$/;

export function parseChatBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "p", lines: para });
    para = [];
  };
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (/^\s*```/.test(line)) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i] ?? "")) {
        code.push(lines[i] ?? "");
        i++;
      }
      i++; // закрывающие ```
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }
    if (!line.trim()) {
      flush();
      i++;
      continue;
    }
    const ul = line.match(UL_RE);
    const ol = line.match(OL_RE);
    if (ul || ol) {
      flush();
      const items: string[] = [];
      const ordered = Boolean(ol);
      const start = ol ? Number(ol[1]) || 1 : 1;
      while (i < lines.length) {
        const cur = lines[i] ?? "";
        const m = ordered ? cur.match(OL_RE) : cur.match(UL_RE);
        if (!m) break;
        items.push((ordered ? m[2] : m[1]) ?? "");
        i++;
      }
      blocks.push(ordered ? { type: "ol", items, start } : { type: "ul", items });
      continue;
    }
    para.push(line);
    i++;
  }
  flush();
  // Одиночный «пункт списка» - это обычный абзац с лишним маркером, а не список.
  return blocks.map((b) => (b.type === "ul" && b.items.length === 1 ? { type: "p", lines: [b.items[0] ?? ""] } : b));
}

const INLINE_RE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)/g;

function renderInline(
  text: string,
  onOpen: ((id: ChatSectionId) => void) | undefined,
  keyBase: string,
): ReactNode[] {
  const out: ReactNode[] = [];
  const parts = splitChatSectionLinks(text);
  parts.forEach((part, pi) => {
    if (part.type === "link") {
      out.push(
        <button
          key={`${keyBase}-l${pi}`}
          type="button"
          data-testid="chat-section-link"
          data-section={part.id}
          className="inline cursor-pointer font-medium text-foreground underline decoration-foreground/40 underline-offset-2 hover:decoration-foreground"
          onClick={() => onOpen?.(part.id)}
        >
          {part.label}
        </button>,
      );
      return;
    }
    const value = part.value;
    let last = 0;
    let k = 0;
    const re = new RegExp(INLINE_RE.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(value))) {
      if (m.index > last)
        out.push(
          <Fragment key={`${keyBase}-${pi}-t${k++}`}>{value.slice(last, m.index)}</Fragment>,
        );
      const tok = m[0];
      if (tok.startsWith("`")) {
        out.push(
          <code
            key={`${keyBase}-${pi}-c${k++}`}
            className="chat-inline-code rounded-[6px] px-[6px] py-[1px] font-mono text-[0.88em]"
          >
            {tok.slice(1, -1)}
          </code>,
        );
      } else {
        out.push(
          <strong key={`${keyBase}-${pi}-b${k++}`} className="font-semibold">
            {tok.slice(2, -2)}
          </strong>,
        );
      }
      last = m.index + tok.length;
    }
    if (last < value.length)
      out.push(<Fragment key={`${keyBase}-${pi}-t${k++}`}>{value.slice(last)}</Fragment>);
  });
  return out;
}

export function ChatMarkdown({
  text,
  onOpen,
}: {
  text: string;
  onOpen?: ((id: ChatSectionId) => void) | undefined;
}) {
  const blocks = parseChatBlocks(text);
  const only = blocks.length === 1 ? blocks[0] : undefined;
  if (only && only.type === "p" && only.lines.length === 1) {
    return <>{renderInline(only.lines[0] ?? "", onOpen, "s")}</>;
  }
  return (
    <div className="chat-md min-w-0 space-y-3" data-testid="chat-markdown">
      {blocks.map((b, bi) => {
        const key = `b${bi}`;
        if (b.type === "code") {
          return (
            <pre
              key={key}
              className="chat-inline-code max-w-full overflow-x-auto rounded-xl px-3 py-2 font-mono text-[0.88em] leading-relaxed"
            >
              <code>{b.text}</code>
            </pre>
          );
        }
        if (b.type === "ul" || b.type === "ol") {
          const items = b.items.map((it, ii) => (
            <li key={ii}>{renderInline(it, onOpen, `${key}-${ii}`)}</li>
          ));
          return b.type === "ul" ? (
            <ul key={key} className="list-disc space-y-1.5 pl-6 marker:text-foreground/70">
              {items}
            </ul>
          ) : (
            <ol
              key={key}
              start={b.start}
              className="list-decimal space-y-1.5 pl-6 marker:text-foreground/70"
            >
              {items}
            </ol>
          );
        }
        return (
          <p key={key} className="whitespace-pre-wrap break-words">
            {b.lines.map((ln, li) => (
              <Fragment key={li}>
                {li > 0 ? <br /> : null}
                {renderInline(ln, onOpen, `${key}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

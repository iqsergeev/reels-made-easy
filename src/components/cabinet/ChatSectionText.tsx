import type { ChatSectionId } from "@/lib/cabinet-chat-links";
import { splitChatSectionLinks } from "@/lib/cabinet-chat-links";

/** Текст ответа помощника: ссылки [Название](cabinet:id) открывают раздел меню без перезагрузки. */
export function ChatSectionText({
  text,
  onOpen,
}: {
  text: string;
  onOpen?: ((id: ChatSectionId) => void) | undefined;
}) {
  const parts = splitChatSectionLinks(text);
  if (!parts.some((part) => part.type === "link")) return <>{text}</>;
  return (
    <>
      {parts.map((part, i) =>
        part.type === "text" ? (
          <span key={i}>{part.value}</span>
        ) : (
          <button
            key={i}
            type="button"
            data-testid="chat-section-link"
            data-section={part.id}
            className="inline cursor-pointer font-medium text-foreground underline decoration-foreground/40 underline-offset-2 hover:decoration-foreground"
            onClick={() => onOpen?.(part.id)}
          >
            {part.label}
          </button>
        ),
      )}
    </>
  );
}

import { hideRemovedFactoryName } from "@/lib/cabinet-chat-links";
import type { ChatSectionId } from "@/lib/cabinet-chat-links";
import { ChatMarkdown } from "@/lib/chat-markdown";
import { stripOkiNextMarkup } from "@/lib/oki-next-steps";
import { normalizeOkiDashes } from "@/lib/oki-dashes";

/** Текст ответа помощника: лёгкая markdown-разметка, ссылки [Название](cabinet:id) открывают раздел меню без перезагрузки. */
export function ChatSectionText({
  text,
  onOpen,
}: {
  text: string;
  onOpen?: ((id: ChatSectionId) => void) | undefined;
}) {
  return <ChatMarkdown text={normalizeOkiDashes(hideRemovedFactoryName(stripOkiNextMarkup(text)))} onOpen={onOpen} />;
}

/** Вложения чата OKI, которые принимает открытая воронка «Видео с подложкой». */
export type OverlayInboxItem = { chatPath: string; name: string };
type Handler = (items: OverlayInboxItem[], topic: string) => void;
const handlers = new Map<string, Handler>();

export const OVERLAY_INBOX_REPLY_RU = "Добавляю эти файлы в подложки выше. Фото станут видео на 6 секунд.";
export const OVERLAY_INBOX_REPLY_EN = "Adding these files to your backings above. Photos become 6 s videos.";

export function registerOverlayInbox(key: string, h: Handler): () => void {
  handlers.set(key, h);
  return () => {
    if (handlers.get(key) === h) handlers.delete(key);
  };
}

export function sendToOverlayInbox(key: string, items: OverlayInboxItem[], topic: string): boolean {
  const handler = handlers.get(key);
  if (!handler || !items.length) return false;
  handler(items, topic);
  return true;
}

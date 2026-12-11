import { useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowUp } from "lucide-react";
import { VoiceDictationButton } from "./VoiceDictationButton";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Нижняя панель на экранах кроме чата: поле «Напиши тут».
 * Настройки открываются шестерёнкой в боковом меню (на телефоне - в шторке),
 * здесь их нет, чтобы не дублировать кнопку.
 * Пока поле пустое - микрофон; появился текст - вместо него кнопка отправки, как в чате.
 * Отправка (кнопкой или Enter) переносит сообщение в чат, там на него приходит ответ.
 */
export function CabinetBottomBar({
  onOpenChat,
  onSendToChat,
  variant = "fixed",
}: {
  /** Больше не отдельная кнопка: оставлено для совместимости вызова. */
  onOpenChat?: () => void;
  onSendToChat: (text: string, autoSend: boolean) => void;
  variant?: "fixed" | "docked";
}) {
  const t = useT();
  const [text, setText] = useState("");

  const [listening, setListening] = useState(false);
  const hasText = text.trim().length > 0;
  // Пока идёт диктовка, микрофон остаётся (им её и останавливают), потом - кнопка отправки.
  const showSend = hasText && !listening;
  const hint = t.onboardingChat.placeholder;

  function submit(e?: FormEvent) {
    e?.preventDefault();
    const v = text.trim();
    if (!v) return;
    onSendToChat(v, true);
    setText("");
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div
      data-testid="cabinet-bottom-bar"
      className={
        variant === "docked"
          ? "w-full"
          : "pointer-events-none relative z-[80] mt-auto shrink-0 px-3 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1.5 lg:px-6"
      }
    >
      <div className={variant === "docked" ? "flex w-full items-center gap-2" : "pointer-events-auto mx-auto flex max-w-3xl items-center justify-center gap-2"}>
        <form
          className="flex min-h-10 min-w-0 flex-1 items-center gap-1 rounded-full border border-border bg-background py-0.5 pl-4 pr-1 shadow-md"
          onSubmit={(e) => submit(e)}
        >
          <input
            data-testid="section-chat-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            placeholder={hint}
            aria-label={hint}
            className="min-w-0 flex-1 bg-transparent py-2.5 text-[16px] outline-none placeholder:text-muted-foreground placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap"
          />
          {showSend ? (
            <button
              type="submit"
              data-testid="section-chat-send"
              aria-label={t.onboardingChat.send}
              className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90"
            >
              <ArrowUp className="size-5" aria-hidden="true" />
            </button>
          ) : (
            <VoiceDictationButton value={text} onChange={setText} onListeningChange={setListening} />
          )}
        </form>
      </div>
    </div>
  );
}

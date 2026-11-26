import { useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowUp } from "lucide-react";
import { SettingsGearButton } from "./CabinetSettingsSheet";
import { VoiceDictationButton } from "./VoiceDictationButton";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Нижняя панель разделов в духе Grok: шестерёнка и поле «Написать в чат».
 * Пока поле пустое - микрофон; появился текст - вместо него кнопка отправки, как в чате.
 * Отправка (кнопкой или Enter) переносит сообщение в чат, там на него приходит ответ.
 */
export function CabinetBottomBar({
  onOpenSettings,
  onOpenChat,
  onSendToChat,
  variant = "fixed",
}: {
  onOpenSettings: () => void;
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
          : "pointer-events-none relative z-[80] mt-auto shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 lg:px-6"
      }
    >
      <div className={variant === "docked" ? "flex w-full items-center gap-2" : "pointer-events-auto mx-auto flex max-w-3xl items-center gap-2"}>
        <SettingsGearButton onClick={onOpenSettings} {...(variant === "fixed" ? { className: "border border-border bg-background text-foreground shadow-md" } : {})} />
        <form
          className="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-full border border-border bg-background py-0.5 pl-4 pr-1 shadow-md"
          onSubmit={(e) => submit(e)}
        >
          <input
            data-testid="section-chat-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            placeholder={t.chatFlow.writeToChat}
            aria-label={t.chatFlow.writeToChat}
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

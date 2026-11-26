import { useState, type FormEvent, type KeyboardEvent } from "react";
import { MessageSquare } from "lucide-react";
import { SettingsGearButton } from "./CabinetSettingsSheet";
import { VoiceDictationButton } from "./VoiceDictationButton";
import { useT } from "@/lib/cabinet-i18n";

/** Нижняя панель разделов в духе Grok: шестерёнка, поле «Написать в чат», круглая кнопка чата. */
export function CabinetBottomBar({
  onOpenSettings,
  onOpenChat,
  onSendToChat,
  variant = "fixed",
}: {
  onOpenSettings: () => void;
  onOpenChat: () => void;
  onSendToChat: (text: string, autoSend: boolean) => void;
  variant?: "fixed" | "docked";
}) {
  const t = useT();
  const [text, setText] = useState("");

  function submit(autoSend: boolean, e?: FormEvent) {
    e?.preventDefault();
    const v = text.trim();
    if (autoSend && !v) {
      onOpenChat();
      return;
    }
    onSendToChat(v, autoSend && Boolean(v));
    setText("");
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      submit(true);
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
          className="flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-full border border-border bg-background px-4 shadow-md"
          onSubmit={(e) => submit(true, e)}
        >
          <input
            data-testid="section-chat-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            placeholder={t.chatFlow.writeToChat}
            aria-label={t.chatFlow.writeToChat}
            className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] outline-none placeholder:text-muted-foreground placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap"
          />
          <VoiceDictationButton value={text} onChange={setText} />
        </form>
        <button
          type="button"
          data-testid="section-open-chat"
          onClick={() => submit(false)}
          aria-label={t.chatFlow.openChat}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-black shadow-md ring-1 ring-black/10 hover:opacity-90"
        >
          <MessageSquare className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

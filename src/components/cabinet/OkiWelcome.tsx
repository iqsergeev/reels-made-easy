/**
 * Первое приветствие OKI (1.238): после регистрации OKI пишет первым и даёт три пути.
 * Живёт на первом экране («Цех») и в «Чате» - один и тот же блок и одна память, так что двух приветствий подряд нет.
 * Платное здесь не упоминается: сначала OKI должен что-то сделать для человека.
 */
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { OKI_AVATAR } from "@/lib/author-unpack";
import { getAuthorUnpackBrief } from "@/lib/author-unpack.functions";
import type { ChatSectionId } from "@/lib/cabinet-chat-links";
import { OkiTalkButton } from "./OkiVoiceControls";
import { OkiVoiceBar } from "./OkiVoiceBar";
import {
  WELCOME_EN,
  WELCOME_LATER_MS,
  WELCOME_RU,
  parseWelcome,
  shouldWelcome,
  welcomeStorageKey,
  type WelcomeChoice,
} from "@/lib/oki-welcome";

const bubble =
  "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-muted px-4 py-2.5 text-[15px] leading-relaxed text-foreground";
const primary =
  "min-h-11 max-w-full cursor-pointer rounded-full bg-foreground px-4 py-2 text-left text-[14px] font-medium text-background transition-opacity hover:opacity-90";
const secondary =
  "min-h-11 max-w-full cursor-pointer rounded-full border border-border bg-background px-4 py-2 text-left text-[14px] font-medium text-foreground transition-colors hover:bg-muted";

function save(userId: string, value: { choice: WelcomeChoice | null; laterUntil: number }) {
  try {
    window.localStorage.setItem(welcomeStorageKey(userId), JSON.stringify(value));
  } catch {
    // Нет localStorage - выбор не запомнится.
  }
}

/** Само приветствие. userId нужен, чтобы запомнить выбор. */
export function OkiWelcome({
  userId,
  variant,
  onOpenSection,
  onHide,
  className,
}: {
  userId: string;
  variant: "cabinet" | "chat";
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
  onHide?: (() => void) | undefined;
  className?: string;
}) {
  const { lang } = useLang();
  const w = lang === "en" ? WELCOME_EN : WELCOME_RU;
  const [picked, setPicked] = useState<null | "forme" | "self">(null);

  const choose = (choice: WelcomeChoice) => {
    save(userId, { choice, laterUntil: 0 });
    if (choice === "meet") {
      onHide?.();
      onOpenSection?.("unpack");
      return;
    }
    setPicked(choice);
  };

  return (
    <div className={cn("min-w-0 space-y-2", className)} data-testid="oki-welcome" data-variant={variant}>
      <div className="flex min-w-0 items-end gap-2">
        <img src={OKI_AVATAR} alt="OKI" width={32} height={32} className="size-8 shrink-0 rounded-full border border-border object-cover" />
        <div className={bubble} data-testid="oki-welcome-text">
          {w.text}
        </div>
      </div>
      {!picked && (
        <div className="flex min-w-0 flex-wrap gap-2 pl-10" role="group" data-testid="oki-welcome-choices">
          <button type="button" className={primary} data-testid="oki-welcome-forme" onClick={() => choose("forme")}>
            {w.choices.forme}
          </button>
          <button type="button" className={secondary} data-testid="oki-welcome-self" onClick={() => choose("self")}>
            {w.choices.self}
          </button>
          <button type="button" className={secondary} data-testid="oki-welcome-meet" onClick={() => choose("meet")}>
            {w.choices.meet}
          </button>
          <button
            type="button"
            data-testid="oki-welcome-later"
            onClick={() => {
              save(userId, { choice: null, laterUntil: Date.now() + WELCOME_LATER_MS });
              onHide?.();
            }}
            className="min-h-11 cursor-pointer rounded-full px-3 py-2 text-[14px] text-muted-foreground transition-colors hover:text-foreground"
          >
            {w.later}
          </button>
        </div>
      )}
      {picked && (
        <>
          <div className="flex min-w-0 items-end gap-2" data-testid="oki-welcome-reply">
            <img src={OKI_AVATAR} alt="OKI" width={32} height={32} className="size-8 shrink-0 rounded-full border border-border object-cover" />
            <div className={bubble}>{w.replies[picked]}</div>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2 pl-10">
            {picked === "forme" && (
              <button
                type="button"
                className={primary}
                data-testid="oki-welcome-go"
                onClick={() => {
                  onHide?.();
                  onOpenSection?.("unpack");
                }}
              >
                {w.go.forme}
              </button>
            )}
            {picked === "self" && variant === "chat" && (
              <button type="button" className={primary} data-testid="oki-welcome-go" onClick={() => onOpenSection?.("studio")}>
                {w.go.studio}
              </button>
            )}
            {picked === "self" && variant === "cabinet" && (
              <button type="button" className={primary} data-testid="oki-welcome-go" onClick={() => onOpenSection?.("chat")}>
                {w.go.chat}
              </button>
            )}
          </div>
        </>
      )}
      {variant === "cabinet" && (
        <div className="pl-10">
          <OkiTalkButton
            onTranscript={() => {
              onHide?.();
              onOpenSection?.("chat");
            }}
          />
        </div>
      )}
      {variant === "cabinet" && <OkiVoiceBar />}
    </div>
  );
}

/** Для первого экрана: сам спрашивает у сервера, новый ли человек, и показывает приветствие один раз. */
export function OkiWelcomeGate({
  onOpenSection,
  className,
}: {
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
  className?: string;
}) {
  const load = useServerFn(getAuthorUnpackBrief);
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.resolve()
      .then(() => load())
      .then((brief) => {
        if (!alive || !brief?.userId) return;
        let mem = parseWelcome(null);
        try {
          mem = parseWelcome(window.localStorage.getItem(welcomeStorageKey(brief.userId)));
        } catch {
          // Приватный режим: память только на эту вкладку.
        }
        if (shouldWelcome(mem, brief, Date.now())) setUserId(brief.userId);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!userId) return null;
  return (
    <OkiWelcome
      userId={userId}
      variant="cabinet"
      onOpenSection={onOpenSection}
      onHide={() => setUserId(null)}
      className={cn("mb-6", className)}
    />
  );
}

import { OkiFace, type OkiFaceState } from "./OkiFace";
import { readOkiVoiceLevel } from "@/lib/oki-voice-session";
import { cn } from "@/lib/utils";

/** Шапка чата OKI: знак и имя по центру, статус подписки мелким текстом сразу под ними. */
export function OkiChatHeader({
  subscriptionLabel,
  faceState = "idle",
  className,
  testId = "oki-chat-header",
}: {
  subscriptionLabel: string;
  faceState?: OkiFaceState;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      className={cn("flex min-w-0 flex-col items-center justify-center text-center", className)}
      data-testid={testId}
    >
      <div className="flex min-w-0 items-center justify-center gap-2">
        <OkiFace
          state={faceState}
          size={28}
          testId="oki-chat-header-face"
          pulse="live"
          levelSource={readOkiVoiceLevel}
        />
        <span className="truncate text-[17px] font-semibold leading-none text-foreground">OKI</span>
      </div>
      <p
        className="cabinet-glass cabinet-glass-pill mt-1.5 inline-flex max-w-full items-center truncate px-2.5 py-1 text-[11px] leading-none text-muted-foreground"
        data-testid="oki-chat-subscription"
      >
        {subscriptionLabel}
      </p>
    </div>
  );
}

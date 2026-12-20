import { OkiFace, type OkiFaceState } from "./OkiFace";
import { readOkiVoiceLevel } from "@/lib/oki-voice-session";
import { cn } from "@/lib/utils";

/** Шапка чата OKI: знак и имя по центру, статус подписки мелким текстом сразу под ними. */
export function OkiChatHeader({
  subscriptionLabel,
  faceState = "idle",
  hideBrand = false,
  className,
  testId = "oki-chat-header",
}: {
  subscriptionLabel: string;
  faceState?: OkiFaceState;
  hideBrand?: boolean;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      className={cn("flex min-w-0 flex-col items-center justify-center text-center", className)}
      data-testid={testId}
    >
      {!hideBrand && (
        <div className="flex min-w-0 items-center justify-center gap-2" data-testid="oki-chat-header-brand">
          <OkiFace
            state={faceState}
            size={28}
            testId="oki-chat-header-face"
            pulse="live"
            levelSource={readOkiVoiceLevel}
          />
          <span className="truncate text-[17px] font-semibold leading-none text-foreground">OKI</span>
        </div>
      )}
      <p
        className={cn(
          "cabinet-glass cabinet-glass-pill inline-flex max-w-full items-center truncate px-2.5 py-1 text-[11px] leading-none text-muted-foreground",
          !hideBrand && "mt-1.5",
        )}
        data-testid="oki-chat-subscription"
      >
        {subscriptionLabel}
      </p>
    </div>
  );
}

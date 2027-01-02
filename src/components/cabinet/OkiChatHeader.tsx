import { OkiFace, type OkiFaceState } from "./OkiFace";
import { CreditTopupButton } from "./CreditTopupDialog";
import { readOkiVoiceLevel } from "@/lib/oki-voice-session";
import { cn } from "@/lib/utils";

/** Компактная прозрачная стеклянная капсула OKI: не занимает всю ширину экрана, переписка уходит под неё. */
export function OkiChatHeader({
  subscriptionLabel,
  faceState = "idle",
  hideBrand = false,
  className,
  testId = "oki-chat-header",
  showTopup = false,
}: {
  showTopup?: boolean;
  subscriptionLabel: string;
  faceState?: OkiFaceState;
  hideBrand?: boolean;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      className={cn(
        "cabinet-glass cabinet-glass-pill pointer-events-auto inline-flex w-fit max-w-[calc(100vw-2rem)] min-w-0 items-center justify-center gap-2 px-3 py-1.5 text-center",
        className,
      )}
      data-testid={testId}
    >
      {!hideBrand && (
        <div className="flex shrink-0 items-center gap-1.5" data-testid="oki-chat-header-brand">
          <OkiFace
            state={faceState}
            size={20}
            testId="oki-chat-header-face"
            pulse="live"
            levelSource={readOkiVoiceLevel}
          />
          <span className="text-[14px] font-semibold leading-none text-foreground">OKI</span>
        </div>
      )}
      {!hideBrand && subscriptionLabel ? (
        <span className="text-[11px] leading-none text-muted-foreground/60" aria-hidden="true">
          ·
        </span>
      ) : null}
      <p
        className="min-w-0 truncate text-[11px] leading-none text-muted-foreground"
        data-testid="oki-chat-subscription"
      >
        {subscriptionLabel}
      </p>
      {showTopup ? (
        <CreditTopupButton
          testId="oki-header-topup"
          className="min-h-7 shrink-0 px-2.5 py-1 text-[11px] font-medium"
        />
      ) : null}
    </div>
  );
}

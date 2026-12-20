import { useEffect, useState, type ReactNode } from "react";
import { markTyped, wasTyped } from "@/lib/chat-typed";
import { cn } from "@/lib/utils";
import { OkiFace } from "./OkiFace";
import { OkiTypewriter } from "./OkiTypewriter";
import { FIRST_RUN_RU as T } from "@/lib/oki-first-run";
import type { CapabilityRoute } from "@/lib/capabilities";

const BOT_CARD =
  "max-w-[88%] break-words rounded-[20px] px-4 py-3 text-[16px] leading-[1.6] chat-bot-bubble text-foreground";
const primary =
  "min-h-10 max-w-full cursor-pointer rounded-full bg-foreground px-3.5 py-1.5 text-left text-[16px] font-medium text-background transition-opacity hover:opacity-90";
const secondary =
  "min-h-10 max-w-full cursor-pointer rounded-full border border-border bg-background px-3.5 py-1.5 text-left text-[16px] font-medium text-foreground transition-colors hover:bg-muted";

/** Шаг печатается машинкой один раз: при повторном показе (возврат в чат, перезагрузка) - сразу целиком (1.479). */
function Msg({ children, testId }: { children: ReactNode; testId: string }) {
  const [animate] = useState(() => !wasTyped("first-run:" + testId));
  useEffect(() => {
    if (animate) markTyped("first-run:" + testId);
  }, [animate, testId]);
  return (
    <div className="flex min-w-0 items-end gap-2" data-testid={testId}>
      <OkiFace state="idle" size={32} label="OKI" />
      <div className={BOT_CARD}>
        <OkiTypewriter enabled={animate}>{children}</OkiTypewriter>
      </div>
    </div>
  );
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="my-1 list-disc space-y-0.5 pl-5">
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  );
}

function Buttons({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-2 pl-10" role="group">
      {children}
    </div>
  );
}

export type FirstRunPrompt = keyof typeof T.prompts;

/** Шаги первого запуска OKI. step - последний показанный шаг (1..5). */
export function OkiFirstRun({
  step,
  onConnect,
  onStep,
  onCapability,
  onPrompt,
  onUpload,
  className,
}: {
  step: number;
  onConnect: () => void;
  /** Перейти к шагу n. */
  onStep: (n: number) => void;
  onCapability: (route: CapabilityRoute) => void;
  onPrompt: (key: FirstRunPrompt) => void;
  onUpload: () => void;
  className?: string;
}) {
  const b3 = T.step3buttons;
  const b4 = T.step4buttons;
  const cap = (route: CapabilityRoute) => {
    onStep(4);
    onCapability(route);
  };
  const ask = (key: FirstRunPrompt) => {
    onStep(5);
    onPrompt(key);
  };
  return (
    <div className={cn("min-w-0 space-y-3", className)} data-testid="oki-first-run" data-step={step}>
      {step <= 1 ? (
        <>
          <Msg testId="oki-first-run-1">{T.step1}</Msg>
          <Buttons>
            <button type="button" className={primary} data-testid="oki-first-run-connect" onClick={onConnect}>
              {T.connect}
            </button>
          </Buttons>
          <p className="pl-10 text-[16px] leading-snug text-muted-foreground" data-testid="oki-first-run-hint">
            {T.hint}
          </p>
        </>
      ) : (
        <Msg testId="oki-first-run-2">{T.step2}</Msg>
      )}
      {step === 2 && (
        <Buttons>
          <button type="button" className={primary} data-testid="oki-first-run-instagram" onClick={onConnect}>
            Instagram
          </button>
          <button type="button" className={secondary} data-testid="oki-first-run-youtube" onClick={onConnect}>
            YouTube
          </button>
          <button type="button" className={secondary} data-testid="oki-first-run-later" onClick={() => onStep(3)}>
            {T.later}
          </button>
        </Buttons>
      )}
      {step >= 3 && (
        <>
          <Msg testId="oki-first-run-3">
            <p>{T.step3intro}</p>
            <List items={T.step3list} />
            <p>{T.step3outro}</p>
          </Msg>
          {step === 3 && (
            <Buttons>
              <button type="button" className={primary} onClick={() => cap({ type: "kind", kind: "neural" })}>
                {b3.video}
              </button>
              <button type="button" className={secondary} onClick={() => cap({ type: "kind", kind: "backing" })}>
                {b3.reel}
              </button>
              <button type="button" className={secondary} onClick={() => cap({ type: "kind", kind: "carousels" })}>
                {b3.carousel}
              </button>
              <button type="button" className={secondary} onClick={() => cap({ type: "kind", kind: "images" })}>
                {b3.image}
              </button>
              <button type="button" className={secondary} onClick={() => cap({ type: "module", module: "heygen" })}>
                {b3.avatar}
              </button>
            </Buttons>
          )}
        </>
      )}
      {step >= 4 && (
        <>
          <Msg testId="oki-first-run-4">
            <p>{T.step4intro}</p>
            <List items={T.step4list} />
            <p>{T.step4outro}</p>
          </Msg>
          {step === 4 && (
            <Buttons>
              <button
                type="button"
                className={primary}
                data-testid="oki-first-run-upload"
                onClick={() => {
                  onStep(5);
                  onUpload();
                }}
              >
                {b4.upload}
              </button>
              <button type="button" className={secondary} onClick={() => ask("scenario")}>
                {b4.scenario}
              </button>
              <button type="button" className={secondary} onClick={() => ask("plan")}>
                {b4.plan}
              </button>
              <button type="button" className={secondary} onClick={() => ask("profile")}>
                {b4.profile}
              </button>
              <button type="button" className={secondary} onClick={() => ask("audience")}>
                {b4.audience}
              </button>
            </Buttons>
          )}
        </>
      )}
      {step >= 5 && <Msg testId="oki-first-run-5">{T.step5}</Msg>}
    </div>
  );
}

import { InChatSubscriptionChoice } from "./InChatSubscriptionChoice";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronUp, LoaderCircle, Send, Upload, X } from "lucide-react";
import { OkiChatHeader } from "./OkiChatHeader";
import { CreditTopupButton, InlineCreditTopup } from "./CreditTopupDialog";
import { isLowCreditsText } from "@/lib/credit-topup-detect";
import { OkiAccountConnectCard, type OkiSocialConnectResult } from "./OkiAccountConnectCard";
import type { ChatAccount } from "@/lib/chat-account";
import type { ConnectPlatform } from "@/lib/instagram-connect";
import { cn } from "@/lib/utils";
import {
  GUIDE_STEPS,
  guideMessageText,
  GUIDE_STEP_LABELS,
  GUIDE_STEP_SHORT,
  type GuideMessage,
  type GuideSession,
  type GuideSetupFacts,
  type GuideStep,
  type GuideStepsMap,
} from "@/lib/oki-guide";
import type { GuideInput, GuideViewResult } from "@/lib/oki-guide.server";
import { okiGuideAct } from "@/lib/oki-guide.functions";
import { uploadOverlay, confirmOverlayUpload } from "@/lib/overlays.functions";
import { GuideBackingsPreview, GuideContentPreview } from "./OkiGuidePreviews";
import { guideBackingReply, guardGuideSocialClaims, mentionsGuideBackings } from "@/lib/oki-guide-context";

export type OkiStartGuideProps = {
  initialView?: Extract<GuideViewResult, { ok: true }> | null | undefined;
  socialAccounts?: ChatAccount[] | undefined;
  facebookPageName?: string | null | undefined;
  autopostActive?: boolean | undefined;
  onConnectSocial?: ((platform: ConnectPlatform, another: boolean) => Promise<OkiSocialConnectResult>) | undefined;
  onPickSubscription?: (() => void) | undefined;
  onViewChange?: ((view: Extract<GuideViewResult, { ok: true }>) => void) | undefined;
  onClose: () => void;
};

function InlineBackingUploader({
  count,
  onUploaded,
  onSkip,
  busy,
}: {
  count: number;
  onUploaded: () => Promise<void>;
  onSkip: () => void;
  busy: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const [localDone, setLocalDone] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErrorText(null);
    let okCount = 0;
    try {
      for (const file of Array.from(files).slice(0, 5)) {
        setStatusText("Загружаю " + file.name + "...");
        const init = await uploadOverlay({
          data: { fileName: file.name, size: file.size, mime: file.type || "video/mp4" },
        });
        if (!init.ok) {
          setErrorText(init.error);
          continue;
        }
        const put = await fetch(init.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "video/mp4" }, body: file });
        if (!put.ok) {
          setErrorText("Не удалось загрузить файл " + file.name + ".");
          continue;
        }
        setStatusText("Обрабатываю " + file.name + "...");
        const done = await confirmOverlayUpload({ data: { overlayId: init.overlayId } });
        if (done.ok) okCount += 1;
        else setErrorText(done.error);
      }
      if (okCount > 0) {
        setStatusText(null);
        setLocalDone(true);
        await onUploaded();
      }
    } catch {
      setErrorText("Ошибка загрузки. Попробуй ещё раз.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="mt-2.5 w-full max-w-full rounded-2xl border border-border bg-card p-3.5 text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[13.5px] font-semibold">Загрузка видео-подложек</div>
        <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11.5px] text-muted-foreground">
          {count > 0 ? "Загружено: " + String(count) : "MP4, MOV, WebM"}
        </span>
      </div>
      {uploading ? (
        <p role="status" className="mt-2 flex items-center gap-2 text-[12.5px] text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />Загружаю и обрабатываю видео - готовые подложки появятся здесь.
        </p>
      ) : count > 0 || localDone ? (
        <GuideBackingsPreview />
      ) : (
        <p className="mt-1.5 text-[12.5px] text-muted-foreground">
          Закинь 1-3 вертикальных видео - они сразу появятся здесь, в чате.
        </p>
      )}
      <input ref={inputRef} type="file" accept="video/mp4,video/quicktime,video/webm" multiple className="hidden" onChange={(e) => void handleFiles(e.target.files)} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={uploading || busy}
          onClick={() => inputRef.current?.click()}
          className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-foreground px-3.5 py-2 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {uploading ? <LoaderCircle className="size-4 animate-spin" /> : <Upload className="size-4" />}
          <span>{uploading ? "Загружаю..." : count > 0 || localDone ? "Добавить ещё видео" : "Выбрать видео"}</span>
        </button>
        <button
          type="button"
          disabled={uploading || busy}
          onClick={onSkip}
          className="cursor-pointer rounded-xl border border-border bg-[var(--pill)] px-3 py-2 text-[12.5px] text-foreground transition-colors hover:bg-accent disabled:opacity-50"
        >
          Пропустить шаг
        </button>
      </div>
      {statusText ? <p className="mt-2 text-[12px] text-muted-foreground">{statusText}</p> : null}
      {errorText ? <p className="mt-2 text-[12px] text-destructive">{errorText}</p> : null}
    </div>
  );
}

function InlineAutopilotCard({
  initialSlots,
  initialPublish,
  onSave,
  onSkip,
  busy,
}: {
  initialSlots: string[];
  initialPublish: boolean;
  onSave: (slots: string[], publish: boolean, manual?: boolean) => Promise<void>;
  onSkip: () => void;
  busy: boolean;
}) {
  const [slots, setSlots] = useState<[string, string, string]>([initialSlots[0] ?? "10:00", initialSlots[1] ?? "15:00", initialSlots[2] ?? "20:00"]);
  const [mode, setMode] = useState<"plan" | "auto" | "manual">(initialPublish ? "auto" : "plan");
  const options = [
    { id: "plan" as const, label: "В Медиаплан" },
    { id: "auto" as const, label: "Публиковать автоматически" },
    { id: "manual" as const, label: "Опубликую сам" },
  ];

  return (
    <div className="mt-2.5 w-full max-w-full rounded-2xl border border-border bg-card p-3.5 text-foreground">
      <div className="text-[13.5px] font-semibold">Медиаплан и публикация (МСК)</div>
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={mode === o.id}
            onClick={() => setMode(o.id)}
            className={cn("cursor-pointer rounded-xl border px-3 py-1.5 text-[12.5px] transition-colors", mode === o.id ? "border-foreground bg-foreground font-semibold text-background" : "border-border bg-[var(--pill)] text-foreground")}
          >
            {o.label}
          </button>
        ))}
      </div>
      {mode === "manual" ? (
        <p className="mt-2 text-[12.5px] text-muted-foreground">
          xReels не будет назначать автоматическую публикацию. Готовый контент можно скачать прямо здесь и скопировать подпись.
        </p>
      ) : (
        <>
          <GuideContentPreview mode="plan" slots={slots} />
          <p className="mt-3 text-[12.5px] text-muted-foreground">Выбери 3 времени публикаций.</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {slots.map((val, idx) => (
              <input
                key={idx}
                type="time"
                aria-label={"Время публикации " + String(idx + 1)}
                value={val}
                onChange={(e) => {
                  const next: [string, string, string] = [...slots];
                  next[idx] = e.target.value;
                  setSlots(next);
                }}
                className="min-w-0 rounded-xl border border-border bg-background px-2.5 py-2 text-[13px] text-foreground"
              />
            ))}
          </div>
        </>
      )}
      {mode === "manual" ? <GuideContentPreview mode="manual" /> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void onSave([...slots], mode === "auto", mode === "manual")}
          className="cursor-pointer rounded-xl bg-foreground px-3.5 py-2 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {mode === "manual" ? "Сохранить: опубликую сам" : "Сохранить медиаплан"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onSkip}
          className="cursor-pointer rounded-xl border border-border bg-[var(--pill)] px-3 py-2 text-[12.5px] text-foreground transition-colors hover:bg-accent disabled:opacity-50"
        >
          Пропустить шаг
        </button>
      </div>
    </div>
  );
}

function displayGuideMessage(msg: GuideMessage, facts: GuideSetupFacts | null): string {
  const text = guideMessageText(msg);
  if (msg.role !== "assistant" || !facts) return text;
  const guarded = guardGuideSocialClaims(text, facts).text;
  if (facts.backingsCount > 0 && (msg.widget?.type === "upload_backings" || msg.widget?.type === "backings_ready" || (!msg.widget && mentionsGuideBackings(guarded)))) {
    return guideBackingReply(guarded, facts);
  }
  return guarded;
}

export function OkiStartGuide({
  initialView,
  socialAccounts,
  facebookPageName,
  autopostActive,
  onConnectSocial,
  onPickSubscription,
  onViewChange,
  onClose,
}: OkiStartGuideProps) {
  const [view, setView] = useState<Extract<GuideViewResult, { ok: true }> | null>(initialView ?? null);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [stepsCollapsed, setStepsCollapsed] = useState(false);
  const feedEndRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);

  const applyResult = useCallback(
    (res: GuideViewResult) => {
      if (res.ok) {
        setError(null);
        setView(res);
        onViewChange?.(res);
      } else if (res.error === "no_credits") {
        setError("Недостаточно кредитов для этого действия. Пополни баланс или пропусти шаг.");
      } else {
        setError("Не удалось обновить гайд. Попробуй ещё раз.");
      }
    },
    [onViewChange],
  );

  const runOp = useCallback(
    async (data: GuideInput) => {
      setBusy(true);
      setError(null);
      try {
        const res = await okiGuideAct({ data });
        applyResult(res);
      } catch {
        setError("Не удалось связаться с сервером. Попробуй ещё раз.");
      } finally {
        setBusy(false);
      }
    },
    [applyResult],
  );

  useEffect(() => {
    if (initialView && (!view || (view.session.messages.length === 0 && initialView.session.messages.length > 0))) {
      setView(initialView);
    }
  }, [initialView, view]);

  useEffect(() => {
    if (startedRef.current) return;
    if (!view || view.session.messages.length === 0) {
      startedRef.current = true;
      void runOp({ op: "start" });
    }
  }, [view, runOp]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [view?.session.messages.length]);

  const sendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || busy) return;
    setInput("");
    await runOp({ op: "message", text: trimmed });
  };

  const session: GuideSession | null = view?.session ?? null;
  const steps: GuideStepsMap | null = view?.steps ?? null;
  const facts: GuideSetupFacts | null = view?.facts ?? null;
  const progress = view?.progress ?? { done: 0, skipped: 0, total: GUIDE_STEPS.length, percent: 0 };
  const balanceLabel =
    facts?.balance !== null && facts?.balance !== undefined ? "С чего начать · " + String(facts.balance) + " кр." : "С чего начать";

  return (
    <div data-testid="oki-start-guide" className="relative flex h-full w-full max-w-full min-w-0 flex-col overflow-x-hidden bg-background text-foreground">
      <div className="flex shrink-0 items-center justify-center px-3 pt-3">
        <OkiChatHeader subscriptionLabel={balanceLabel} showTopup />
      </div>

      <div className="mx-auto mt-3 w-full max-w-[780px] shrink-0 px-3">
        <div className="rounded-2xl border border-border bg-card p-3 sm:p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-semibold">Настройка кабинета</span>
              <span data-testid="guide-progress-badge" className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11.5px] text-foreground">
                {String(progress.done) + " из " + String(progress.total)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStepsCollapsed((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-2.5 py-1 text-[11.5px] text-foreground transition-colors hover:bg-accent"
              >
                <span>{stepsCollapsed ? "Показать шаги" : "Свернуть"}</span>
                {stepsCollapsed ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть гайд"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-2.5 py-1 text-[11.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="size-3.5" />
                <span>В чат</span>
              </button>
            </div>
          </div>

          <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[var(--pill)]">
            <div className="h-full rounded-full bg-foreground transition-all duration-300" style={{ width: String(progress.percent) + "%" }} />
          </div>

          {!stepsCollapsed && steps ? (
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
              {GUIDE_STEPS.map((step, idx) => {
                const st = steps[step];
                const active = session?.currentStep === step;
                return (
                  <button
                    key={step}
                    type="button"
                    disabled={busy}
                    data-testid={"guide-step-" + step}
                    data-status={st}
                    onClick={() => void runOp({ op: "select_step", step })}
                    className={cn(
                      "flex min-w-0 cursor-pointer items-center gap-1.5 rounded-xl border px-2 py-1.5 text-left text-[11.5px] transition-colors",
                      active ? "border-foreground bg-[var(--pill)] font-semibold text-foreground" : st === "done" ? "border-border bg-background/60 text-foreground" : "border-border/70 bg-background/30 text-muted-foreground hover:bg-accent",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
                        st === "done" ? "bg-[var(--pill)] text-foreground" : active ? "bg-foreground text-background" : "border border-border text-muted-foreground",
                      )}
                    >
                      {st === "done" ? <Check className="size-2.5" /> : st === "skipped" ? "-" : idx + 1}
                    </span>
                    <span className="truncate">{GUIDE_STEP_SHORT[step].ru}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mx-auto min-h-0 w-full max-w-[780px] flex-1 overflow-y-auto overflow-x-hidden px-3 py-4">
        <div className="flex flex-col gap-3.5">
          {(session?.messages ?? []).map((msg: GuideMessage) => (
            <div key={msg.id} className={cn("flex w-full min-w-0 flex-col", msg.role === "user" ? "items-end" : "items-start")}>
              <div
                className={cn(
                  "max-w-[92%] break-words rounded-2xl px-3.5 py-2.5 text-[14px] leading-relaxed sm:max-w-[82%]",
                  msg.role === "user" ? "border border-border bg-[var(--pill)] text-foreground" : "text-foreground",
                )}
              >
                <p className="whitespace-pre-wrap">{displayGuideMessage(msg, facts)}</p>
              </div>
              {msg.role === "assistant" && isLowCreditsText(displayGuideMessage(msg, facts)) ? (
                session?.messages[session.messages.length - 1]?.id === msg.id ? <><InlineCreditTopup /><InChatSubscriptionChoice /></> : <div className="mt-2 flex flex-wrap gap-2"><CreditTopupButton /><InChatSubscriptionChoice /></div>
              ) : null}

              {msg.widget?.type === "memory_saved" ? (
                <div className="mt-2 w-full max-w-full rounded-2xl border border-border bg-card p-3 text-[13px]">
                  <div className="flex items-center gap-2 font-semibold">
                    <Check className="size-4 shrink-0" />
                    <span>Моя память сохранена</span>
                  </div>
                  <p className="mt-1 text-[12.5px] text-muted-foreground">{msg.widget.summary}</p>
                </div>
              ) : null}

              {msg.widget?.type === "connect_socials" ? (
                <div className="mt-2 w-full max-w-full">
                  <OkiAccountConnectCard
                    socialAccounts={socialAccounts}
                    facebookPageName={facebookPageName}
                    autopostActive={autopostActive}
                    onConnect={onConnectSocial}
                    onPickSubscription={onPickSubscription}
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runOp({ op: "refresh_facts" })}
                      className="cursor-pointer rounded-xl bg-foreground px-3.5 py-2 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      Проверить подключение
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runOp({ op: "skip", step: "socials" })}
                      className="cursor-pointer rounded-xl border border-border bg-[var(--pill)] px-3 py-2 text-[12.5px] text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                    >
                      Пропустить шаг
                    </button>
                  </div>
                </div>
              ) : null}

              {msg.widget?.type === "upload_backings" ? (
                <InlineBackingUploader
                  count={facts?.backingsCount ?? msg.widget.count}
                  busy={busy}
                  onUploaded={async () => { await runOp({ op: "backings_uploaded" }); }}
                  onSkip={() => void runOp({ op: "skip", step: "backings" })}
                />
              ) : null}

              {msg.widget?.type === "autopilot_setup" ? (
                <InlineAutopilotCard
                  initialSlots={msg.widget.slots}
                  initialPublish={msg.widget.publish}
                  busy={busy}
                  onSave={async (slots, publish, manual) => { await runOp({ op: "save_autopilot", slots, publish, ...(manual ? { manual: true } : {}) }); }}
                  onSkip={() => void runOp({ op: "skip", step: "autopilot" })}
                />
              ) : null}

              {msg.widget?.type === "backings_ready" || (msg.role === "assistant" && !msg.widget && mentionsGuideBackings(msg.text) && (facts?.backingsCount ?? 0) > 0) ? (
                <GuideBackingsPreview />
              ) : null}

              {msg.widget?.type === "manual_publish" ? <GuideContentPreview mode="manual" /> : null}

              {msg.widget?.type === "pending_action" && session?.pendingAction?.id === msg.widget.action.id ? (
                <div data-testid="guide-pending-card" className="mt-2.5 w-full max-w-full rounded-2xl border border-border bg-card p-3.5 text-foreground">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[13.5px] font-semibold">{msg.widget.action.title}</div>
                    <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11.5px] text-foreground">
                      {String(msg.widget.action.price) + " кр." + (msg.widget.action.balance !== null ? " · остаток " + String(msg.widget.action.balance) : "")}
                    </span>
                  </div>
                  {(() => {
                    const action = msg.widget.action;
                    const balance = facts?.balance ?? action.balance;
                    if (balance === null || balance === undefined) return null;
                    return balance < action.price || balance < 20
                      ? <><InlineCreditTopup /><InChatSubscriptionChoice /></>
                      : <div className="mt-2 flex flex-wrap gap-2"><CreditTopupButton /><InChatSubscriptionChoice /></div>;
                  })()}
                  <p className="mt-1.5 text-[12.5px] text-muted-foreground">{msg.widget.action.summary}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      data-testid="guide-confirm-action"
                      onClick={() => void runOp({ op: "confirm", id: msg.widget!.type === "pending_action" ? msg.widget!.action.id : "" })}
                      className="cursor-pointer rounded-xl bg-foreground px-3.5 py-2 text-[13px] font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {"Да, запускай (" + String(msg.widget.action.price) + " кр.)"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runOp({ op: "skip", step: msg.widget!.type === "pending_action" && msg.widget!.action.kind === "analysis" ? "analysis" : "first_reel" })}
                      className="cursor-pointer rounded-xl border border-border bg-[var(--pill)] px-3 py-2 text-[12.5px] text-foreground transition-colors hover:bg-accent disabled:opacity-50"
                    >
                      Пропустить шаг
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runOp({ op: "cancel_pending" })}
                      className="cursor-pointer px-2 py-2 text-[12px] text-muted-foreground hover:text-foreground"
                    >
                      Позже
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
          {busy ? (
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              <span>OKI думает...</span>
            </div>
          ) : null}
          {error ? <p className="text-[13px] text-destructive">{error}</p> : null}
          {error && isLowCreditsText(error) ? <><InlineCreditTopup /><InChatSubscriptionChoice /></> : null}
          <div ref={feedEndRef} />
        </div>
      </div>

      <div className="mx-auto w-full max-w-[780px] shrink-0 px-3 pb-3 pt-1">
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2">
          <input
            type="text"
            value={input}
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }}
            placeholder={session ? "Ответь OKI по шагу «" + GUIDE_STEP_LABELS[session.currentStep].ru + "»..." : "Напиши OKI..."}
            className="min-w-0 flex-1 bg-transparent text-[16px] text-foreground outline-none placeholder:text-muted-foreground sm:text-[14px]"
          />
          <button
            type="button"
            disabled={busy || !input.trim()}
            onClick={() => void sendMessage()}
            aria-label="Отправить"
            className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            <Send className="size-4" />
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-muted-foreground">
          <span>Ответ OKI - 1 кредит</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runOp({ op: "finish" })}
            className="cursor-pointer hover:text-foreground"
          >
            Завершить гайд
          </button>
        </div>
      </div>
    </div>
  );
}

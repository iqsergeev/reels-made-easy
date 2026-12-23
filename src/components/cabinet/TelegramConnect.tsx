import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import { TelegramIcon } from "./TelegramIcon";
import { useChatAnswered, useTelegramActions, useTelegramPolling } from "./telegram-status";

const btn =
  "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-background px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
const primaryBtn =
  "inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground px-4 text-[15px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

/** Ключ «полоску в чате скрыли» - тогда подключение остаётся только в меню. */
export const TG_STRIP_HIDDEN_KEY = "reels-tg-strip-hidden";

function readHidden(): boolean {
  try {
    return window.localStorage.getItem(TG_STRIP_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Полоска над лентой чата (не прокручивается вместе с историей): «Подключить Telegram».
 * Только если бот доступен и ещё не подключён; можно скрыть - значок в меню остаётся.
 */
export function TelegramChatStrip({
  className,
  ready = false,
}: {
  className?: string;
  /** Распаковка уже пройдена (по данным кабинета). Иначе ждём первый ответ в чате. */
  ready?: boolean;
}) {
  const T = useT().telegram;
  const answered = useChatAnswered();
  const { status, linked, busy, link, error, connect } = useTelegramActions(T.error);
  const [hidden, setHidden] = useState(true);
  useEffect(() => setHidden(readHidden()), []);

  if (!status?.available || linked || hidden || !(ready || answered)) return null;
  return (
    <div className={className}>
      <div
        data-testid="telegram-strip"
        className="flex min-h-10 min-w-0 flex-col justify-center rounded-xl border border-border bg-card px-2 py-0.5 text-[13px] leading-snug sm:px-2.5 sm:py-1"
      >
        <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap sm:gap-2">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[#2AABEE] text-white">
            <TelegramIcon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-medium">{T.stripTitle}</div>
            <div className="hidden truncate text-[12px] text-muted-foreground sm:block">{T.stripText}</div>
          </div>
          {link ? (
            <a className={btn} href={link} target="_blank" rel="noopener noreferrer">
              {T.openLink}
            </a>
          ) : (
            <button type="button" className={btn} disabled={busy} onClick={() => void connect()}>
              {busy ? T.opening : T.connect}
            </button>
          )}
          <button
            type="button"
            aria-label={T.hide}
            title={T.hide}
            onClick={() => {
              try {
                window.localStorage.setItem(TG_STRIP_HIDDEN_KEY, "1");
              } catch {
                // приватный режим - скроем до перезагрузки
              }
              setHidden(true);
            }}
            className="-mr-1 inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        {link && <p className="mt-1.5 text-[12px] text-muted-foreground">{T.linkHint}</p>}
        {error && (
          <p role="alert" className="mt-1.5 text-[12px] text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

/** Поп-ап статуса: подключить по ссылке-коду или отключить (с подтверждением). */
export function TelegramDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const T = useT().telegram;
  const { status, linked, busy, link, error, connect, disconnect } = useTelegramActions(T.error);
  const [confirming, setConfirming] = useState(false);
  useTelegramPolling(open);
  useEffect(() => {
    if (!open) setConfirming(false);
  }, [open]);
  if (!status?.available) return null;
  const bot = status.bot;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="telegram-dialog"
        className="w-[min(92vw,400px)] max-w-none gap-4 rounded-2xl p-5"
      >
        <div className="flex items-center gap-3 pr-6">
          <span className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[#2AABEE] text-white">
            <TelegramIcon className="size-6" />
            <StatusDot
              on={linked}
              className="absolute -bottom-0.5 -right-0.5 size-3.5 ring-[3px] ring-background"
            />
          </span>
          <div className="min-w-0">
            <DialogTitle className="text-[17px] font-semibold leading-tight">
              {T.dialogTitle}
            </DialogTitle>
            <div
              data-testid="telegram-dialog-status"
              className={cn(
                "mt-0.5 text-[14px] font-medium",
                linked ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground",
              )}
            >
              {linked ? T.statusOn : T.statusOff}
              {linked && status.username ? ` · @${status.username}` : ""}
            </div>
          </div>
        </div>
        <DialogDescription className="text-[14px] leading-snug text-muted-foreground">
          {T.dialogLead.replace("{bot}", bot)}
        </DialogDescription>
        {linked && status.blocked && (
          <p className="text-[13px] text-muted-foreground">{T.blocked}</p>
        )}

        {!linked && (
          <div className="space-y-2">
            {link ? (
              <a className={primaryBtn} href={link} target="_blank" rel="noopener noreferrer">
                <TelegramIcon className="size-[18px]" />
                {T.openLink}
              </a>
            ) : (
              <button
                type="button"
                className={primaryBtn}
                disabled={busy}
                onClick={() => void connect()}
              >
                <TelegramIcon className="size-[18px]" />
                {busy ? T.opening : T.connect}
              </button>
            )}
            {link && <p className="text-center text-[13px] text-muted-foreground">{T.linkHint}</p>}
          </div>
        )}

        {linked && !confirming && (
          <button
            type="button"
            className={cn(btn, "h-10 w-full")}
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            {T.disconnect}
          </button>
        )}
        {linked && confirming && (
          <div
            data-testid="telegram-confirm"
            className="space-y-3 rounded-xl border border-border p-3"
          >
            <p className="text-[14px] leading-snug">{T.confirm}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void disconnect().then((ok) => ok && setConfirming(false))}
                className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center rounded-full bg-destructive px-3 text-[14px] font-semibold text-destructive-foreground disabled:opacity-50"
              >
                {T.confirmYes}
              </button>
              <button
                type="button"
                className={cn(btn, "flex-1")}
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                {T.cancel}
              </button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="text-[13px] text-destructive">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function StatusDot({ on, className }: { on: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-tg-dot={on ? "on" : "off"}
      className={cn(
        "rounded-full",
        on ? "bg-emerald-500" : "bg-zinc-400 dark:bg-zinc-500",
        className,
      )}
    />
  );
}

/** Значок в пункте «Чат» главного меню: иконка Telegram с точкой статуса, по клику - поп-ап. */
export function TelegramMenuStatus() {
  const T = useT().telegram;
  const { status, linked } = useTelegramActions(T.error);
  const [open, setOpen] = useState(false);
  if (!status?.available) return null;
  const label = linked ? T.menuOn : T.menuOff;
  return (
    <>
      <button
        type="button"
        data-testid="telegram-menu-status"
        data-linked={linked ? "true" : "false"}
        aria-label={label}
        title={label}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={cn(
          "relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          linked ? "text-[#2AABEE]" : "text-muted-foreground",
        )}
      >
        <TelegramIcon className="size-[18px]" />
        <StatusDot on={linked} className="absolute right-1 top-1 size-2 ring-2 ring-background" />
      </button>
      <TelegramDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

/**
 * Карточка «Telegram» в настройках аккаунта (1.479): подключить бот по одноразовой ссылке
 * t.me/<бот>?start=<код> и писать ему вместо чата на сайте. Подключён - «Подключён @username» и «Отключить».
 * Пока на сервере нет токена бота (available=false), карточка видна, но кнопка неактивна и стоит «Скоро».
 */
export function TelegramSettingsCard() {
  const T = useT().telegram;
  const { status, linked, busy, link, error, connect, disconnect } = useTelegramActions(T.error);
  const [confirming, setConfirming] = useState(false);
  // Статус не пришёл (сеть, сервер) - через 6 секунд перестаём писать «Проверяю…» и показываем «Скоро».
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setWaited(true), 6000);
    return () => window.clearTimeout(id);
  }, []);
  const available = Boolean(status?.available);
  const loading = status === null && !waited;
  const username = status?.available ? status.username : null;
  const bot = status?.available ? status.bot : null;

  return (
    <section
      id="settings-telegram"
      className="mt-8 scroll-mt-4"
      data-testid="settings-telegram"
      aria-labelledby="settings-telegram-title"
    >
      <h2 id="settings-telegram-title" className="text-[17px]">
        {T.dialogTitle}
      </h2>
      <div className="mt-4 min-w-0 rounded-2xl border border-border bg-card p-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="relative inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[#2AABEE] text-white">
            <TelegramIcon className="size-5" />
            {available && (
              <StatusDot
                on={linked}
                className="absolute -bottom-0.5 -right-0.5 size-3 ring-[3px] ring-card"
              />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p
              data-testid="settings-telegram-status"
              className={cn(
                "text-[14px] font-semibold",
                linked ? "text-emerald-600 dark:text-emerald-400" : "text-foreground",
              )}
            >
              {loading
                ? T.settingsLoading
                : !available
                  ? T.settingsSoon
                  : linked
                    ? username
                      ? T.settingsLinkedAs.replace("{username}", username)
                      : T.statusOn
                    : T.statusOff}
            </p>
            <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
              {available && bot ? T.settingsLeadBot.replace("{bot}", bot) : T.settingsLead}
            </p>
            {linked && status?.available && status.blocked && (
              <p className="mt-1 text-[13px] text-muted-foreground">{T.blocked}</p>
            )}
          </div>
        </div>

        {!linked && (
          <div className="mt-3 space-y-2">
            {link ? (
              <a
                className={cn(primaryBtn, "text-[13px]")}
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="settings-telegram-open"
              >
                <TelegramIcon className="size-4" />
                {T.openLink}
              </a>
            ) : (
              <button
                type="button"
                className={cn(primaryBtn, "text-[13px]")}
                disabled={!available || busy}
                onClick={() => void connect()}
                data-testid="settings-telegram-connect"
              >
                <TelegramIcon className="size-4" />
                {busy ? T.opening : T.connect}
              </button>
            )}
            {link && <p className="text-center text-[13px] text-muted-foreground">{T.linkHint}</p>}
          </div>
        )}

        {linked && !confirming && (
          <button
            type="button"
            className={cn(btn, "mt-3 h-10 w-full")}
            disabled={busy}
            onClick={() => setConfirming(true)}
            data-testid="settings-telegram-disconnect"
          >
            {T.disconnect}
          </button>
        )}
        {linked && confirming && (
          <div
            data-testid="settings-telegram-confirm"
            className="mt-3 space-y-3 rounded-xl border border-border p-3"
          >
            <p className="text-[13px] leading-snug">{T.confirm}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void disconnect().then((ok) => ok && setConfirming(false))}
                className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full bg-destructive px-3 text-[13px] font-semibold text-destructive-foreground disabled:opacity-50"
              >
                {T.confirmYes}
              </button>
              <button
                type="button"
                className={cn(btn, "h-10 flex-1")}
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                {T.cancel}
              </button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-2 text-[13px] text-destructive">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

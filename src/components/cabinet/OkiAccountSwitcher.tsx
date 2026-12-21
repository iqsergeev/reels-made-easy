import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronDown, Plus, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { accountHandle, type ChatAccount, type ChatAccountPlatform } from "@/lib/chat-account";
import { PlatformIcon } from "./AccountHandle";

const RU = {
  account: "Аккаунт",
  generalShort: "Общий",
  generalTitle: "Общий профиль",
  generalSub: "Базовая экспертность",
  headerTitle: "Аккаунт для OKI",
  headerSub: "Вся память и ответы OKI подстраиваются под выбранный аккаунт",
  addAccount: "Добавить аккаунт",
  pickPlatform: "Выбери площадку - подключим прямо здесь:",
  openMemory: "Открыть «Мою память»",
  menuLabel: "Переключить аккаунт OKI",
  platformInstagram: "Instagram",
  platformTiktok: "TikTok",
  platformFacebook: "Facebook",
};

const EN: typeof RU = {
  account: "Account",
  generalShort: "General",
  generalTitle: "General profile",
  generalSub: "Base expertise",
  headerTitle: "OKI account",
  headerSub: "All OKI memory and answers follow the selected account",
  addAccount: "Add account",
  pickPlatform: "Pick a platform to connect right here:",
  openMemory: "Open My memory",
  menuLabel: "Switch OKI account",
  platformInstagram: "Instagram",
  platformTiktok: "TikTok",
  platformFacebook: "Facebook",
};

const PLATFORMS: { id: ChatAccountPlatform; key: "platformInstagram" | "platformTiktok" | "platformFacebook" }[] = [
  { id: "instagram", key: "platformInstagram" },
  { id: "tiktok", key: "platformTiktok" },
  { id: "facebook", key: "platformFacebook" },
];

export type OkiAccountSwitcherProps = {
  accounts: ChatAccount[];
  active: ChatAccount | null;
  lang: "ru" | "en";
  onSelect: (id: string | null) => void;
  onConnectPlatform?: ((platform: ChatAccountPlatform) => void) | undefined;
  onOpenMemory?: (() => void) | undefined;
  className?: string | undefined;
};

/**
 * Компактный монохромный переключатель аккаунта в правом верхнем углу чата OKI.
 * Помещается на 360px iPhone Safari без пересечения с центральной капсулой OKI и кнопкой меню.
 */
export function OkiAccountSwitcher({
  accounts,
  active,
  lang,
  onSelect,
  onConnectPlatform,
  onOpenMemory,
  className,
}: OkiAccountSwitcherProps) {
  const t = lang === "en" ? EN : RU;
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setAdding(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setAdding(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const triggerLabel = active
    ? accountHandle(active)
    : accounts.length > 0
      ? t.generalShort
      : t.account;

  return (
    <div ref={wrapRef} className={cn("relative", className)} data-testid="oki-account-switcher">
      <button
        type="button"
        data-testid="oki-account-switcher-trigger"
        aria-label={t.menuLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((v) => !v);
          setAdding(false);
        }}
        className="cabinet-glass cabinet-glass-pill pointer-events-auto inline-flex h-10 max-w-[116px] cursor-pointer items-center gap-1.5 px-2.5 text-[12px] font-medium text-foreground shadow-sm transition-colors hover:bg-[var(--glass-fill-strong)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-[200px] sm:px-3"
      >
        <span className="flex shrink-0 items-center text-foreground/90" aria-hidden="true">
          {active ? (
            <PlatformIcon platform={active.platform} className="size-3.5" />
          ) : (
            <User className="size-3.5" />
          )}
        </span>
        <span className="min-w-0 truncate leading-none" data-testid="oki-account-switcher-label">
          {triggerLabel}
        </span>
        <ChevronDown
          className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t.headerTitle}
          data-testid="oki-account-switcher-menu"
          className="pointer-events-auto absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(300px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-border bg-popover p-2 text-popover-foreground shadow-xl"
        >
          <div className="px-2.5 pb-2 pt-1">
            <p className="text-[13px] font-semibold text-foreground">{t.headerTitle}</p>
            <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{t.headerSub}</p>
          </div>

          <div className="max-h-[240px] space-y-0.5 overflow-y-auto border-t border-border pt-1.5">
            {accounts.map((acc) => {
              const selected = active?.id === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  data-testid={`oki-account-option-${acc.id}`}
                  onClick={() => {
                    onSelect(acc.id);
                    setOpen(false);
                    setAdding(false);
                  }}
                  className={cn(
                    "flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected && "bg-muted/80",
                  )}
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full border border-border bg-background text-foreground">
                    <PlatformIcon platform={acc.platform} className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-foreground">
                      {accountHandle(acc)}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {acc.platform === "instagram"
                        ? t.platformInstagram
                        : acc.platform === "tiktok"
                          ? t.platformTiktok
                          : t.platformFacebook}
                    </span>
                  </span>
                  {selected ? (
                    <Check className="size-4 shrink-0 text-foreground" aria-hidden="true" data-testid="oki-account-selected-check" />
                  ) : null}
                </button>
              );
            })}

            <button
              type="button"
              data-testid="oki-account-option-base"
              onClick={() => {
                onSelect(null);
                setOpen(false);
                setAdding(false);
              }}
              className={cn(
                "flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active === null && "bg-muted/80",
              )}
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-full border border-border bg-background text-foreground">
                <User className="size-3.5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px] font-medium text-foreground">
                  {t.generalTitle}
                </span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {t.generalSub}
                </span>
              </span>
              {active === null ? (
                <Check className="size-4 shrink-0 text-foreground" aria-hidden="true" data-testid="oki-account-selected-check" />
              ) : null}
            </button>
          </div>

          <div className="mt-1.5 border-t border-border pt-1.5">
            {!adding ? (
              <button
                type="button"
                data-testid="oki-account-add"
                onClick={() => setAdding(true)}
                className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13.5px] font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full border border-border bg-background text-foreground">
                  <Plus className="size-4" aria-hidden="true" />
                </span>
                <span>{t.addAccount}</span>
              </button>
            ) : (
              <div className="rounded-xl border border-border bg-background/70 p-2" data-testid="oki-account-connect-inline">
                <p className="px-1 text-[12px] leading-snug text-muted-foreground">{t.pickPlatform}</p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {PLATFORMS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      data-testid={`oki-account-connect-${p.id}`}
                      onClick={() => {
                        setOpen(false);
                        setAdding(false);
                        onConnectPlatform?.(p.id);
                      }}
                      className="flex min-h-11 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card px-1.5 py-2 text-[11.5px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <PlatformIcon platform={p.id} className="size-4" />
                      <span className="truncate">{t[p.key]}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {onOpenMemory ? (
              <button
                type="button"
                data-testid="oki-account-open-memory"
                onClick={() => {
                  setOpen(false);
                  setAdding(false);
                  onOpenMemory();
                }}
                className="mt-0.5 flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-[12.5px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t.openMemory}</span>
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { Check, KeyRound, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  KEY_EXPIRY_OPTIONS,
  MCP_AREAS,
  MCP_AREA_LABEL,
  defaultScopes,
  hasAnyScope,
  type McpArea,
  type McpScopes,
} from "@/lib/mcp-scopes";

/**
 * Окно «Создать ключ» (как в Virale): название, права по разделам xReels (чтение и запись отдельно)
 * и срок действия. Запись включает чтение. Сам ключ покажем один раз после создания.
 */
const COPY = {
  ru: {
    title: "Новый API-ключ",
    lead: "Выбери, к каким разделам у ассистента будет доступ. Запись включает чтение.",
    name: "Название",
    namePlaceholder: "Например, «Grok на ноутбуке»",
    access: "Доступ по разделам",
    read: "Чтение",
    write: "Запись",
    writeNote: "Аккаунт подключается с полными правами. При необходимости отдельные действия можно отключить в настройках ключа.",
    fullAccess: "Полные права",
    expiry: "Срок действия",
    never: "Без срока",
    days: (d: number) => (d === 365 ? "1 год" : `${d} дней`),
    allRead: "Чтение везде",
    none: "Включи хотя бы один раздел.",
    create: "Создать ключ",
    cancel: "Отмена",
  },
  en: {
    title: "New API key",
    lead: "Choose which sections the assistant can access. Write includes read.",
    name: "Name",
    namePlaceholder: "E.g. «Grok on laptop»",
    access: "Access by section",
    read: "Read",
    write: "Write",
    writeNote: "The account connects with full access. If needed, you can turn off individual actions in the key settings.",
    fullAccess: "Full access",
    expiry: "Expires",
    never: "Never",
    days: (d: number) => (d === 365 ? "1 year" : `${d} days`),
    allRead: "Read everywhere",
    none: "Turn on at least one section.",
    create: "Create key",
    cancel: "Cancel",
  },
};

export type NewKeyInput = { name: string; scopes: McpScopes; expiresInDays: number | null };

function Toggle({ on, label, onClick, testId }: { on: boolean; label: string; onClick: () => void; testId: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        "inline-flex h-8 min-w-0 items-center gap-1 rounded-full border px-3 text-[13px] font-medium transition-colors",
        on
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground",
      )}
    >
      {on && <Check className="size-3.5" aria-hidden="true" />}
      {label}
    </button>
  );
}

export function McpKeyDialog({
  open,
  onOpenChange,
  onCreate,
  busy,
  error,
  lang,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreate: (input: NewKeyInput) => void;
  busy: boolean;
  error: string | null;
  lang: "ru" | "en";
}) {
  const c = COPY[lang];
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<McpScopes>(defaultScopes);
  const [expires, setExpires] = useState<number | null>(null);

  useEffect(() => {
    if (open) {
      setName("");
      setScopes(defaultScopes());
      setExpires(null);
    }
  }, [open]);

  function flip(area: McpArea, what: "read" | "write") {
    setScopes((s) => {
      const cur = s[area];
      const next =
        what === "write"
          ? { read: cur.write ? cur.read : true, write: !cur.write }
          : { read: !cur.read, write: cur.read ? false : cur.write };
      return { ...s, [area]: next };
    });
  }

  const any = hasAnyScope(scopes);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90dvh] w-[calc(100vw-24px)] max-w-[520px] overflow-y-auto overflow-x-hidden rounded-2xl border-border bg-card p-4 sm:p-6 dark:bg-[#1c1c1c]"
        data-testid="api-key-dialog"
      >
        <DialogHeader className="text-left">
          <DialogTitle className="text-[18px]">{c.title}</DialogTitle>
          <DialogDescription className="text-[13.5px] leading-snug">{c.lead}</DialogDescription>
        </DialogHeader>
        <form
          className="min-w-0 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (any && !busy) onCreate({ name, scopes, expiresInDays: expires });
          }}
        >
          <label className="block min-w-0">
            <span className="mb-1 block text-[12.5px] font-medium text-muted-foreground">{c.name}</span>
            <input
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              placeholder={c.namePlaceholder}
              className="h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-[16px] sm:text-[14px] dark:border-white/10 dark:bg-[#151515]"
              data-testid="api-key-name"
            />
          </label>

          <div className="min-w-0">
            <div className="mb-1.5 flex min-w-0 items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-muted-foreground">{c.access}</span>
              <button
                type="button"
                className="text-[12.5px] font-medium text-foreground underline decoration-foreground/30 underline-offset-4"
                onClick={() => setScopes(defaultScopes())}
              >
                {c.fullAccess}
              </button>
            </div>
            <ul className="min-w-0 divide-y divide-border rounded-xl border border-border" data-testid="api-key-scopes">
              {MCP_AREAS.map((a) => (
                <li key={a} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5" data-testid={`scope-${a}`}>
                  <span className="min-w-0 text-[14px]">{MCP_AREA_LABEL[a][lang]}</span>
                  <span className="flex shrink-0 gap-1.5">
                    <Toggle on={scopes[a].read} label={c.read} onClick={() => flip(a, "read")} testId={`scope-${a}-read`} />
                    <Toggle on={scopes[a].write} label={c.write} onClick={() => flip(a, "write")} testId={`scope-${a}-write`} />
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12.5px] leading-snug text-muted-foreground" data-testid="api-key-full-access-note">{c.writeNote}</p>
          </div>

          <div className="min-w-0">
            <span className="mb-1.5 block text-[12.5px] font-medium text-muted-foreground">{c.expiry}</span>
            <div className="flex min-w-0 flex-wrap gap-1.5" role="radiogroup" aria-label={c.expiry}>
              {KEY_EXPIRY_OPTIONS.map((d) => (
                <Toggle
                  key={String(d)}
                  on={expires === d}
                  label={d ? c.days(d) : c.never}
                  onClick={() => setExpires(d)}
                  testId={`expiry-${d ?? "never"}`}
                />
              ))}
            </div>
          </div>

          {(!any || error) && (
            <p role="alert" className="text-[13px] text-destructive">
              {!any ? c.none : error}
            </p>
          )}

          <div className="flex min-w-0 flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" className="rounded-full" onClick={() => onOpenChange(false)}>
              {c.cancel}
            </Button>
            <Button type="submit" variant="hero" className="h-11 rounded-xl px-5" disabled={!any || busy} data-testid="api-key-dialog-create">
              {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <KeyRound className="size-4" aria-hidden="true" />}
              {c.create}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

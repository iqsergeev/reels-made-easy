import { useCallback, useEffect, useState } from "react";
import { Plug, RefreshCw } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { getMcpStatus, type McpStatus } from "@/lib/mcp-status.functions";
import { ago } from "@/lib/mcp-ago";

/**
 * Компактный бейдж статуса MCP в чате: «MCP подключён · клиент · N мин назад» или «MCP не подключён»
 * (клик - раздел «Подключить MCP»). Обновляется опросом раз в 20 с, пока вкладка видна;
 * кнопка с иконкой - живая проверка (запрос к серверу MCP + ключи). Отдельный компонент: в чат вставлен одной строкой.
 */
const POLL_MS = 20_000;

const T = {
  ru: {
    on: "MCP подключён",
    off: "MCP не подключён",
    down: "Сервер MCP не отвечает",
    check: "Проверить подключение",
    justNow: "только что",
    min: "мин назад",
    hours: "ч назад",
  },
  en: {
    on: "MCP connected",
    off: "MCP not connected",
    down: "MCP server is not responding",
    check: "Check connection",
    justNow: "just now",
    min: "min ago",
    hours: "h ago",
  },
};

/** Последний полученный статус на эту вкладку (общий для всех плашек). */
let lastStatus: McpStatus | null = null;

export function McpStatusBadge({
  onOpen,
  className,
  variant = "pill",
}: {
  onOpen?: () => void;
  className?: string;
  /** pill - компактная пилюля; tab - вкладка, прикреплённая к низу поля ввода на стартовом экране. */
  variant?: "pill" | "tab";
}) {
  const { lang: rawLang } = useLang();
  const t = T[rawLang === "en" ? "en" : "ru"];
  // Прошлый статус - сразу при повторном открытии чата, без появления плашки через долю секунды.
  const [status, setStatusState] = useState<McpStatus | null>(() => lastStatus);
  const setStatus = useCallback((next: McpStatus | null | ((prev: McpStatus | null) => McpStatus | null)) => {
    setStatusState((prev) => {
      const v = typeof next === "function" ? next(prev) : next;
      lastStatus = v;
      return v;
    });
  }, []);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async (live: boolean) => {
    try {
      const res = await getMcpStatus({ data: { live } });
      setStatus((prev) => (res.ok || !prev ? res : { ...prev, reachable: res.reachable }));
    } catch {
      /* оставляем прежний статус */
    }
    setNow(Date.now());
  }, []);

  useEffect(() => {
    void load(false);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(false);
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [load]);

  // Пока статус грузится - пустое место той же высоты: поле ввода и стартовый экран не сдвигаются, когда плашка появится.
  if (!status)
    return (
      <div
        aria-hidden="true"
        className={cn(variant === "tab" ? "mx-auto h-[52px] w-[calc(100%-40px)]" : "h-7", className)}
        data-testid="mcp-status-badge-placeholder"
      />
    );
  const down = status.reachable === false;
  const on = status.connected && !down;
  const label = down
    ? t.down
    : on
      ? [t.on, status.client, status.lastUsedAt ? ago(status.lastUsedAt, now, t) : null]
          .filter(Boolean)
          .join(" · ")
      : t.off;

  const tab = variant === "tab";
  return (
    <div
      className={cn(
        "flex min-w-0 max-w-full items-center justify-center gap-1",
        tab && "chat-mcp-tab mx-auto w-[calc(100%-40px)] rounded-b-[20px] px-3 pb-2 pt-3",
        className,
      )}
      data-testid="mcp-status-badge"
      data-variant={variant}
      data-state={down ? "down" : on ? "on" : "off"}
    >
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "inline-flex min-w-0 max-w-full items-center gap-1.5 font-medium transition-colors",
          tab
            ? "h-8 cursor-pointer rounded-full px-2 text-[14px] text-muted-foreground hover:text-foreground"
            : "h-7 rounded-full border border-border bg-background px-2.5 text-[12px] text-muted-foreground hover:text-foreground",
        )}
        data-testid="mcp-status-badge-open"
      >
        <span
          className={cn(
            "inline-block size-1.5 shrink-0 rounded-full",
            on ? "bg-emerald-500" : down ? "bg-destructive" : "bg-muted-foreground/50",
          )}
          aria-hidden="true"
        />
        <Plug className="size-3 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate" data-testid="mcp-status-badge-text">
          {label}
        </span>
      </button>
      <button
        type="button"
        onClick={async () => {
          if (checking) return;
          setChecking(true);
          await load(true);
          setChecking(false);
        }}
        disabled={checking}
        aria-label={t.check}
        title={t.check}
        className={cn(
          "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground",
          !tab && "border border-border bg-background",
        )}
        data-testid="mcp-status-badge-check"
      >
        <RefreshCw className={cn("size-3", checking && "animate-spin")} aria-hidden="true" />
      </button>
    </div>
  );
}

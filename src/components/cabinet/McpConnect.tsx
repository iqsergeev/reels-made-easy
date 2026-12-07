import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, LoaderCircle, Plug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { MCP_SERVER_URL, type ApiKeyItem } from "@/lib/api-keys";
import { createApiKey, listApiKeys, revokeApiKey } from "@/lib/api-keys.functions";
import { cn } from "@/lib/utils";

/**
 * «Подключить MCP»: xReels как MCP-сервер в твоём ИИ-ассистенте (URL + API-ключ) и API-ключи.
 * Ключ показываем один раз сразу после создания; в списке - только начало ключа.
 * Фон - серые карточки кабинета, без фиолетового; тексты на «ты», только короткое тире.
 */
type ClientId = "claude" | "vscode" | "other";
const KEY_PLACEHOLDER = { ru: "ТВОЙ_КЛЮЧ", en: "YOUR_KEY" } as const;

const COPY = {
  ru: {
    title: "Подключить MCP",
    lead: "Подключи xReels к своему ИИ-ассистенту: он сможет читать профиль, подложки, библиотеку и медиаплан, генерировать хуки и запускать сборку роликов.",
    anyClient: "Подойдёт любой MCP-совместимый клиент.",
    urlLabel: "Адрес сервера",
    tabs: { claude: "Claude", vscode: "VS Code", other: "Другой клиент" } as Record<ClientId, string>,
    tabsLabel: "Тип клиента",
    step1: "Создай API-ключ и сразу скопируй его - он показывается один раз.",
    step2: {
      claude: "Выполни в терминале команду, подставив ключ:",
      vscode: "Добавь в файл .vscode/mcp.json - ключ VS Code спросит при первом запуске:",
      other: "Добавь сервер в настройки MCP своего клиента: тип Streamable HTTP, адрес и заголовок с ключом.",
    } as Record<ClientId, string>,
    step3: "Перезапусти клиент и попроси ассистента, например: «Покажи мои ролики в xReels».",
    createKey: "Создать API-ключ",
    copy: "Скопировать",
    copied: "Скопировано",
    keysTitle: "API-ключи",
    keysLead: "Ключ даёт доступ к твоему кабинету через MCP. Не публикуй его; если ключ утёк - отзови его.",
    namePlaceholder: "Название, например «Ноутбук»",
    nameLabel: "Название ключа",
    newKeyTitle: "Твой новый ключ",
    newKeyHint: "Сохрани его сейчас: после закрытия мы его больше не покажем.",
    hide: "Готово, я сохранил",
    empty: "Ключей пока нет.",
    created: "Создан",
    lastUsed: "Использован",
    never: "ещё не использовался",
    revoke: "Отозвать",
    revokeConfirm: "Точно отозвать? Клиенты с этим ключом потеряют доступ.",
    revokeYes: "Да, отозвать",
    cancel: "Отмена",
    loading: "Загружаем…",
  },
  en: {
    title: "Connect MCP",
    lead: "Connect xReels to your AI assistant: it can read your profile, clips, library and media plan, generate hooks and start reel builds.",
    anyClient: "Any MCP-compatible client works.",
    urlLabel: "Server URL",
    tabs: { claude: "Claude", vscode: "VS Code", other: "Other client" } as Record<ClientId, string>,
    tabsLabel: "Client type",
    step1: "Create an API key and copy it right away - it is shown only once.",
    step2: {
      claude: "Run this command in your terminal with your key:",
      vscode: "Add this to .vscode/mcp.json - VS Code asks for the key on first start:",
      other: "Add the server in your client MCP settings: Streamable HTTP, the URL and a header with your key.",
    } as Record<ClientId, string>,
    step3: "Restart the client and ask the assistant, for example: «Show my reels in xReels».",
    createKey: "Create API key",
    copy: "Copy",
    copied: "Copied",
    keysTitle: "API keys",
    keysLead: "A key gives access to your cabinet over MCP. Keep it private; revoke it if it leaks.",
    namePlaceholder: "Name, e.g. «Laptop»",
    nameLabel: "Key name",
    newKeyTitle: "Your new key",
    newKeyHint: "Save it now: we will not show it again.",
    hide: "Done, I saved it",
    empty: "No keys yet.",
    created: "Created",
    lastUsed: "Used",
    never: "not used yet",
    revoke: "Revoke",
    revokeConfirm: "Revoke this key? Clients using it lose access.",
    revokeYes: "Yes, revoke",
    cancel: "Cancel",
    loading: "Loading…",
  },
};

export function mcpSnippet(client: ClientId, key: string): string {
  if (client === "claude") {
    return `claude mcp add --transport http xreels ${MCP_SERVER_URL} --header "Authorization: Bearer ${key}"`;
  }
  if (client === "vscode") {
    return JSON.stringify(
      {
        servers: {
          xreels: { type: "http", url: MCP_SERVER_URL, headers: { Authorization: "Bearer ${input:xreels-key}" } },
        },
        inputs: [{ type: "promptString", id: "xreels-key", description: "xReels API key", password: true }],
      },
      null,
      2,
    );
  }
  return JSON.stringify(
    { mcpServers: { xreels: { type: "http", url: MCP_SERVER_URL, headers: { Authorization: `Bearer ${key}` } } } },
    null,
    2,
  );
}

function CopyButton({
  text,
  label,
  done,
  testId,
  compact = false,
}: {
  text: string;
  label: string;
  done: string;
  testId?: string;
  /** На узком экране - только иконка, чтобы строка с адресом не переносилась. */
  compact?: boolean;
}) {
  const [ok, setOk] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="shrink-0 rounded-full"
      data-testid={testId}
      aria-label={ok ? done : label}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(
          () => {
            setOk(true);
            window.setTimeout(() => setOk(false), 1500);
          },
          () => {},
        );
      }}
    >
      {ok ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      <span className={compact ? "sr-only sm:not-sr-only" : undefined}>{ok ? done : label}</span>
    </Button>
  );
}

const card = "min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5";
const code =
  "min-w-0 whitespace-pre-wrap rounded-xl bg-muted px-3 py-2 font-mono text-[12.5px] leading-relaxed text-foreground [overflow-wrap:anywhere]";

function fmtDate(iso: string, lang: "ru" | "en") {
  return new Date(iso).toLocaleDateString(lang === "en" ? "en-GB" : "ru-RU", { day: "numeric", month: "short", year: "numeric" });
}

export function McpConnect() {
  const { lang: rawLang } = useLang();
  const lang = rawLang === "en" ? "en" : "ru";
  const c = COPY[lang];
  const [client, setClient] = useState<ClientId>("claude");
  const [keys, setKeys] = useState<ApiKeyItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listApiKeys()
      .then((res) => {
        if (!alive) return;
        setKeys(res.keys);
        if (!res.ok && res.error) setError(res.error);
      })
      .catch(() => alive && setKeys([]));
    return () => {
      alive = false;
    };
  }, []);

  async function create() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await createApiKey({ data: { name } });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setFresh(res.key);
      setName("");
      setKeys((k) => [res.item, ...(k ?? [])]);
      window.setTimeout(() => document.getElementById("mcp-keys")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch {
      setError(lang === "en" ? "Could not create a key. Try again." : "Не получилось создать ключ. Попробуй ещё раз.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setError(null);
    const res = await revokeApiKey({ data: { id } }).catch(() => ({ ok: false, error: undefined }));
    setConfirmId(null);
    if (!res.ok) {
      setError(res.error ?? (lang === "en" ? "Could not revoke the key." : "Не получилось отозвать ключ."));
      return;
    }
    setKeys((k) => (k ?? []).filter((x) => x.id !== id));
  }

  const snippet = mcpSnippet(client, fresh ?? KEY_PLACEHOLDER[lang]);

  return (
    <div className="mx-auto w-full min-w-0 max-w-[760px] space-y-4 overflow-x-hidden" data-testid="mcp-section">
      <section className={card} aria-labelledby="mcp-title" data-testid="mcp-card">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
            <Plug className="size-4" aria-hidden="true" />
          </span>
          <h2 id="mcp-title" className="min-w-0 text-[18px] font-semibold leading-tight">
            {c.title}
          </h2>
        </div>
        <p className="mt-3 text-[14px] leading-snug text-muted-foreground">{c.lead}</p>

        <div className="mt-4">
          <p className="text-[13px] text-muted-foreground">{c.urlLabel}</p>
          <div className="mt-1.5 flex min-w-0 items-center gap-2">
            <code className={cn(code, "flex-1 whitespace-nowrap py-2.5 [overflow-wrap:normal]")} data-testid="mcp-url">
              {MCP_SERVER_URL}
            </code>
            <CopyButton text={MCP_SERVER_URL} label={c.copy} done={c.copied} testId="mcp-copy-url" compact />
          </div>
        </div>

        <div role="tablist" aria-label={c.tabsLabel} className="mt-4 flex min-w-0 flex-wrap gap-2">
          {(Object.keys(c.tabs) as ClientId[]).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={client === id}
              data-testid={`mcp-tab-${id}`}
              onClick={() => setClient(id)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors",
                client === id
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              {c.tabs[id]}
            </button>
          ))}
        </div>

        <ol className="mt-4 space-y-4" role="tabpanel" data-testid="mcp-steps">
          <li className="flex min-w-0 gap-3">
            <Step n={1} />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-[14px] leading-snug">{c.step1}</p>
              <Button
                type="button"
                variant="hero"
                className="h-10 rounded-full px-5"
                onClick={() => void create()}
                disabled={busy}
                data-testid="mcp-create-key"
              >
                {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <KeyRound className="size-4" aria-hidden="true" />}
                {c.createKey}
              </Button>
            </div>
          </li>
          <li className="flex min-w-0 gap-3">
            <Step n={2} />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-[14px] leading-snug">{c.step2[client]}</p>
              <pre className={code} data-testid="mcp-snippet">
                {snippet}
              </pre>
              <CopyButton text={snippet} label={c.copy} done={c.copied} testId="mcp-copy-snippet" />
            </div>
          </li>
          <li className="flex min-w-0 gap-3">
            <Step n={3} />
            <p className="min-w-0 flex-1 text-[14px] leading-snug">{c.step3}</p>
          </li>
        </ol>
        <p className="mt-4 text-[13px] text-muted-foreground" data-testid="mcp-any-client">
          {c.anyClient}
        </p>
      </section>

      <section id="mcp-keys" className={cn(card, "scroll-mt-20")} aria-labelledby="mcp-keys-title" data-testid="api-keys">
        <h2 id="mcp-keys-title" className="text-[17px] font-semibold">
          {c.keysTitle}
        </h2>
        <p className="mt-1.5 text-[14px] leading-snug text-muted-foreground">{c.keysLead}</p>

        {fresh && (
          <div className="mt-4 min-w-0 rounded-xl border border-border bg-muted/60 p-3" data-testid="api-key-fresh">
            <p className="text-[14px] font-semibold">{c.newKeyTitle}</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{c.newKeyHint}</p>
            <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
              <code className={cn(code, "flex-1 bg-background")} data-testid="api-key-value">
                {fresh}
              </code>
              <CopyButton text={fresh} label={c.copy} done={c.copied} testId="api-key-copy" />
            </div>
            <Button type="button" variant="ghost" size="sm" className="mt-2 rounded-full" onClick={() => setFresh(null)}>
              {c.hide}
            </Button>
          </div>
        )}

        <form
          className="mt-4 flex min-w-0 flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <input
            aria-label={c.nameLabel}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            placeholder={c.namePlaceholder}
            className="h-10 min-w-0 flex-1 basis-48 rounded-full border border-border bg-background px-4 text-[16px] sm:text-[14px]"
          />
          <Button type="submit" variant="outline" className="h-10 rounded-full px-4" disabled={busy} data-testid="api-key-create">
            <KeyRound className="size-4" aria-hidden="true" />
            {c.createKey}
          </Button>
        </form>

        {error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <ul className="mt-4 divide-y divide-border" data-testid="api-key-list">
          {keys === null && <li className="py-3 text-[14px] text-muted-foreground">{c.loading}</li>}
          {keys?.length === 0 && <li className="py-3 text-[14px] text-muted-foreground">{c.empty}</li>}
          {keys?.map((k) => (
            <li key={k.id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3" data-testid="api-key-item">
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium">{k.name || "MCP"}</p>
                <p className="text-[12.5px] text-muted-foreground">
                  <span className="font-mono">{k.prefix}…</span> · {c.created} {fmtDate(k.createdAt, lang)} ·{" "}
                  {k.lastUsedAt ? `${c.lastUsed} ${fmtDate(k.lastUsedAt, lang)}` : c.never}
                </p>
              </div>
              {confirmId === k.id ? (
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="text-[13px] text-muted-foreground">{c.revokeConfirm}</span>
                  <Button type="button" variant="destructive" size="sm" className="rounded-full" onClick={() => void revoke(k.id)} data-testid="api-key-revoke-yes">
                    {c.revokeYes}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={() => setConfirmId(null)}>
                    {c.cancel}
                  </Button>
                </div>
              ) : (
                <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => setConfirmId(k.id)} data-testid="api-key-revoke">
                  {c.revoke}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Step({ n }: { n: number }) {
  return (
    <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[13px] font-semibold text-foreground">
      {n}
    </span>
  );
}

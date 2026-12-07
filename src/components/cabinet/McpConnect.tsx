import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink, KeyRound, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { MCP_SERVER_URL, type ApiKeyItem } from "@/lib/api-keys";
import { createApiKey, listApiKeys, revokeApiKey } from "@/lib/api-keys.functions";
import { cn } from "@/lib/utils";
import { ChatGptIcon, ClaudeCodeIcon, ClaudeIcon, GrokIcon } from "./mcp-client-icons";

/**
 * «Подключить MCP»: xReels как MCP-сервер в твоём ИИ-клиенте. Сверху hero с иконками клиентов,
 * ниже вкладки клиентов и карточки шагов (действие прибито к низу карточки), под ними - API-ключи.
 * Claude, ChatGPT и Grok подключаются по URL через OAuth (страница /oauth/authorize, вставка ключа),
 * Claude Code - командой с заголовком. Ключ показываем один раз сразу после создания.
 * Тёмная тема - карточки #2a2a2a на #1f1f1f, светлая - серые карточки кабинета; без фиолетового.
 */
type ClientId = "claude" | "chatgpt" | "claudecode" | "grok";
const CLIENTS: ClientId[] = ["claude", "chatgpt", "claudecode", "grok"];
const KEY_PLACEHOLDER = { ru: "ТВОЙ_КЛЮЧ", en: "YOUR_KEY" } as const;
const CLIENT_ICON: Record<ClientId, (p: { className?: string }) => ReactNode> = {
  claude: ClaudeIcon,
  chatgpt: ChatGptIcon,
  claudecode: ClaudeCodeIcon,
  grok: GrokIcon,
};
const CLIENT_LINK: Partial<Record<ClientId, string>> = {
  claude: "https://claude.ai/settings/connectors",
  chatgpt: "https://chatgpt.com/#settings/Connectors",
  grok: "https://grok.com/connectors",
};

type StepAction = "url" | "link" | "key" | "command";
type StepText = { title: string; text: string; action: StepAction; link?: string };

const COPY = {
  ru: {
    title: "xReels MCP для любого ИИ",
    lead: "Управляй роликами, подложками и медиапланом прямо из любимого ИИ-инструмента.",
    tabsLabel: "ИИ-клиент",
    tabs: { claude: "Claude", chatgpt: "ChatGPT", claudecode: "Claude Code", grok: "Grok" } as Record<ClientId, string>,
    steps: {
      claude: [
        { title: "Скопируй URL коннектора xReels", text: "Этот URL ты вставишь в Claude на следующем шаге", action: "url" },
        {
          title: "Открой Claude - Настройки - Коннекторы - Добавить свой коннектор",
          text: "Кнопка ниже откроет claude.ai: добавь свой коннектор, назови его xReels и вставь URL",
          action: "link",
          link: "Добавить коннектор",
        },
        {
          title: "Нажми Add и следуй инструкции",
          text: "Claude покажет окно xReels: вставь API-ключ, созданный здесь, и запускай задачи прямо в чате Claude",
          action: "key",
        },
      ],
      chatgpt: [
        { title: "Скопируй URL коннектора xReels", text: "Этот URL ты вставишь в ChatGPT на следующем шаге", action: "url" },
        {
          title: "Добавь xReels в разделе коннекторов",
          text: "Нажми «Добавить» - «Свой MCP-сервер». Имя - xReels, URL - из шага 1, аутентификация - OAuth",
          action: "link",
          link: "Добавить плагин",
        },
        { title: "Подключи и вставь API-ключ", text: "Дальше вызывай xReels прямо в чате", action: "key" },
      ],
      claudecode: [
        {
          title: "Выполни команду в терминале",
          text: "Команда ниже уже содержит URL коннектора и добавит xReels в Claude Code",
          action: "command",
        },
        {
          title: "Создай API-ключ и начни",
          text: "Замени ТВОЙ_КЛЮЧ на созданный ключ и попроси Claude Code поработать с xReels",
          action: "key",
        },
      ],
      grok: [
        { title: "Скопируй URL коннектора xReels", text: "Этот URL ты вставишь в Grok на следующем шаге", action: "url" },
        {
          title: "Открой Grok - Коннекторы - New Connector - Custom",
          text: "Кнопка ниже откроет grok.com: создай свой коннектор, назови его xReels и вставь URL",
          action: "link",
          link: "Добавить коннектор",
        },
        {
          title: "Войди и вставь API-ключ",
          text: "Grok покажет окно xReels: вставь API-ключ, созданный здесь, и запускай задачи прямо в чате Grok",
          action: "key",
        },
      ],
    } as Record<ClientId, StepText[]>,
    anyClient: "Подойдёт и любой другой MCP-совместимый клиент",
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
    title: "xReels MCP for any AI",
    lead: "Manage your reels, clips and media plan right from your favorite AI tool.",
    tabsLabel: "AI client",
    tabs: { claude: "Claude", chatgpt: "ChatGPT", claudecode: "Claude Code", grok: "Grok" } as Record<ClientId, string>,
    steps: {
      claude: [
        { title: "Copy the xReels connector URL", text: "You will paste this URL into Claude in the next step", action: "url" },
        {
          title: "Open Claude - Settings - Connectors - Add custom connector",
          text: "The button below opens claude.ai: add a custom connector, name it xReels and paste the URL",
          action: "link",
          link: "Add connector",
        },
        {
          title: "Click Add and follow the instructions",
          text: "Claude will show the xReels window: paste the API key created here and run tasks right in the Claude chat",
          action: "key",
        },
      ],
      chatgpt: [
        { title: "Copy the xReels connector URL", text: "You will paste this URL into ChatGPT in the next step", action: "url" },
        {
          title: "Add xReels in the connectors section",
          text: "Click «Add» - «Custom MCP server». Name - xReels, URL - from step 1, authentication - OAuth",
          action: "link",
          link: "Add plugin",
        },
        { title: "Connect and paste the API key", text: "Then call xReels right in the chat", action: "key" },
      ],
      claudecode: [
        { title: "Run the command in your terminal", text: "The command below already contains the connector URL and adds xReels to Claude Code", action: "command" },
        { title: "Create an API key and start", text: "Replace YOUR_KEY with the created key and ask Claude Code to work with xReels", action: "key" },
      ],
      grok: [
        { title: "Copy the xReels connector URL", text: "You will paste this URL into Grok in the next step", action: "url" },
        {
          title: "Open Grok - Connectors - New Connector - Custom",
          text: "The button below opens grok.com: create a custom connector, name it xReels and paste the URL",
          action: "link",
          link: "Add connector",
        },
        {
          title: "Sign in and paste the API key",
          text: "Grok will show the xReels window: paste the API key created here and run tasks right in the Grok chat",
          action: "key",
        },
      ],
    } as Record<ClientId, StepText[]>,
    anyClient: "Any other MCP-compatible client works too",
    createKey: "Create API key",
    copy: "Copy",
    copied: "Copied",
    keysTitle: "API keys",
    keysLead: "A key gives access to your account via MCP. Do not share it; if a key leaks, revoke it.",
    namePlaceholder: "Name, e.g. «Laptop»",
    nameLabel: "Key name",
    newKeyTitle: "Your new key",
    newKeyHint: "Save it now: we will not show it again after you close this.",
    hide: "Done, I saved it",
    empty: "No keys yet.",
    created: "Created",
    lastUsed: "Used",
    never: "not used yet",
    revoke: "Revoke",
    revokeConfirm: "Revoke for sure? Clients using this key will lose access.",
    revokeYes: "Yes, revoke",
    cancel: "Cancel",
    loading: "Loading…",
  },
};

/** Команда для Claude Code: URL коннектора и заголовок с ключом. */
export function mcpSnippet(key: string): string {
  return `claude mcp add --transport http xreels ${MCP_SERVER_URL} --header "Authorization: Bearer ${key}"`;
}

/** Кнопка-иконка копирования внутри поля. */
function CopyIcon({ text, label, done, testId }: { text: string; label: string; done: string; testId?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
      data-testid={testId}
      aria-label={ok ? done : label}
      title={ok ? done : label}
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
    </button>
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

const card = "min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5 dark:bg-muted";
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
      window.setTimeout(() => document.getElementById("mcp-fresh")?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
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

  const snippet = mcpSnippet(fresh ?? KEY_PLACEHOLDER[lang]);
  const steps = c.steps[client];

  function action(step: StepText) {
    if (step.action === "url") {
      return (
        <div className={field}>
          <code className="min-w-0 flex-1 truncate font-mono text-[13px]" data-testid="mcp-url">
            {MCP_SERVER_URL}
          </code>
          <CopyIcon text={MCP_SERVER_URL} label={c.copy} done={c.copied} testId="mcp-copy-url" />
        </div>
      );
    }
    if (step.action === "command") {
      return (
        <div className={field}>
          <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre py-1 font-mono text-[12.5px] leading-relaxed" data-testid="mcp-snippet">
            {snippet}
          </pre>
          <CopyIcon text={snippet} label={c.copy} done={c.copied} testId="mcp-copy-snippet" />
        </div>
      );
    }
    if (step.action === "link") {
      return (
        <a
          href={CLIENT_LINK[client]}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-foreground/25 text-[14px] font-semibold text-foreground transition-colors hover:bg-foreground/5"
          data-testid="mcp-open-client"
        >
          {step.link}
          <ExternalLink className="size-4" aria-hidden="true" />
        </a>
      );
    }
    return (
      <button
        type="button"
        onClick={() => void create()}
        disabled={busy}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#FFF04D] text-[14px] font-semibold text-[#111111] transition-colors hover:bg-[#f5e53f] disabled:opacity-70"
        data-testid="mcp-create-key"
      >
        {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <KeyRound className="size-4" aria-hidden="true" />}
        {c.createKey}
      </button>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1040px] space-y-4 overflow-x-hidden" data-testid="mcp-section">
      <header className="px-2 pb-2 pt-4 text-center" data-testid="mcp-hero">
        <ClientFan />
        <h2 id="mcp-title" className="mx-auto mt-6 max-w-[640px] text-[26px] font-bold leading-tight tracking-tight sm:text-[34px]">
          {c.title}
        </h2>
        <p className="mx-auto mt-2 max-w-[440px] text-[15px] leading-snug text-muted-foreground">{c.lead}</p>
      </header>

      <section className="min-w-0 rounded-3xl border border-border bg-card p-3 sm:p-4 dark:bg-muted" aria-labelledby="mcp-title" data-testid="mcp-card">
        <div role="tablist" aria-label={c.tabsLabel} className="flex min-w-0 flex-wrap gap-2">
          {CLIENTS.map((id) => {
            const Icon = CLIENT_ICON[id];
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={client === id}
                data-testid={`mcp-tab-${id}`}
                onClick={() => setClient(id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[13.5px] font-medium transition-colors",
                  client === id
                    ? "bg-background text-foreground shadow-sm dark:bg-[#3a3a3a]"
                    : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
                {c.tabs[id]}
              </button>
            );
          })}
        </div>

        <ol
          role="tabpanel"
          data-testid="mcp-steps"
          className={cn("mt-3 grid min-w-0 gap-3", steps.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2")}
        >
          {steps.map((step, i) => (
            <li key={`${client}-${i}`} className="flex min-w-0 flex-col rounded-2xl bg-muted p-4 dark:bg-[#2a2a2a]" data-testid="mcp-step">
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-foreground/30 text-[13px] font-semibold">
                {i + 1}
              </span>
              <p className="mt-3 text-[15px] font-semibold leading-snug text-foreground">{step.title}</p>
              <p className="mt-1.5 text-[13.5px] leading-snug text-muted-foreground">{step.text}</p>
              <div className="mt-auto min-w-0 pt-4">{action(step)}</div>
            </li>
          ))}
        </ol>

        {fresh && (
          <div id="mcp-fresh" className="mt-3 min-w-0 scroll-mt-20 rounded-2xl bg-muted p-4 dark:bg-[#2a2a2a]" data-testid="api-key-fresh">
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

        <p className="mt-3 pb-1 text-center text-[13px] text-muted-foreground" data-testid="mcp-any-client">
          {c.anyClient}
        </p>
      </section>

      <section id="mcp-keys" className={cn(card, "scroll-mt-20")} aria-labelledby="mcp-keys-title" data-testid="api-keys">
        <h2 id="mcp-keys-title" className="text-[17px] font-semibold">
          {c.keysTitle}
        </h2>
        <p className="mt-1.5 text-[14px] leading-snug text-muted-foreground">{c.keysLead}</p>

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

const field =
  "flex h-11 min-w-0 items-center gap-1 rounded-xl border border-border bg-background pl-3 pr-1 text-foreground dark:border-white/10 dark:bg-[#1f1f1f]";

/** Веер плиток с иконками ИИ-клиентов, в центре - xReels. */
function ClientFan() {
  const tiles: { key: string; node: ReactNode; rot: number; y: number }[] = [
    { key: "chatgpt", node: <ChatGptIcon className="size-7 text-foreground" />, rot: -14, y: 14 },
    { key: "claude", node: <ClaudeIcon className="size-7" />, rot: -7, y: 4 },
    { key: "xreels", node: <img src="/favicon.svg" alt="xReels" className="size-full rounded-[18px]" />, rot: 0, y: 0 },
    { key: "grok", node: <GrokIcon className="size-7 text-foreground" />, rot: 7, y: 4 },
    { key: "claudecode", node: <ClaudeCodeIcon className="size-7" />, rot: 14, y: 14 },
  ];
  return (
    <div className="flex items-end justify-center" aria-hidden="true">
      {tiles.map((t) => (
        <span
          key={t.key}
          style={{ transform: `translateY(${t.y}px) rotate(${t.rot}deg)` }}
          className={cn(
            "-mx-1 inline-flex shrink-0 items-center justify-center border border-border bg-background shadow-sm dark:border-white/10 dark:bg-[#2a2a2a]",
            t.key === "xreels" ? "relative z-10 size-[76px] overflow-hidden rounded-[20px] p-0" : "size-14 rounded-2xl sm:size-16",
          )}
        >
          {t.node}
        </span>
      ))}
    </div>
  );
}

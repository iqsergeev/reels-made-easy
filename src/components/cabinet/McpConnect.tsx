import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, Clock3, Copy, KeyRound, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { MCP_SERVER_URL, type ApiKeyItem } from "@/lib/api-keys";
import { isExpired, normalizeScopes, scopesSummary } from "@/lib/mcp-scopes";
import { McpKeyDialog, type NewKeyInput } from "./McpKeyDialog";
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  setApiKeyActions,
} from "@/lib/api-keys.functions";
import { cn } from "@/lib/utils";
import { ago } from "@/lib/mcp-ago";
import { getMcpStatus } from "@/lib/mcp-status.functions";
import type { McpUsageClient } from "@/lib/mcp-client-detect";
import { ChatGptIcon, ClaudeCodeIcon, ClaudeIcon, GrokIcon } from "./mcp-client-icons";

/**
 * «Подключить MCP» в языке кабинета: шапка с адресом сервера (копия в один клик),
 * слева список сервисов строками (иконка, способ подключения), справа одна карточка
 * с вертикальной лентой шагов. Claude, ChatGPT и Grok входят через окно xReels (OAuth,
 * /oauth/authorize), Claude Code - командой, куда сразу подставляется новый ключ.
 * Ниже - блок «API-ключи». Без фиолетового, «ты», только короткое тире.
 */
type ClientId = "claude" | "chatgpt" | "claudecode" | "grok";
const CLIENTS: ClientId[] = ["grok", "claude", "chatgpt", "claudecode"];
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

type StepAction = "url" | "link" | "key" | "command" | "cursorJson" | "grokForm" | "none";
type StepText = { title: string; text: string; action: StepAction; link?: string };
type ClientText = { name: string; how: string; time: string; steps: StepText[] };

const COPY = {
  ru: {
    title: "Подключи к xReels свою нейросетку",
    lead: "Ролики, подложки и медиаплан - прямо из чата. Выбери сервис, и мы покажем, что нажать.",
    urlLabel: "Адрес сервера",
    listLabel: "Сервисы",
    clients: {
      claude: {
        name: "Claude",
        how: "Коннектор, вход через xReels",
        time: "около минуты",
        steps: [
          {
            title: "Возьми адрес сервера",
            text: "Он понадобится в Claude. Копируй кнопкой в поле.",
            action: "url",
          },
          {
            title: "Добавь коннектор в Claude",
            text: "В claude.ai: Настройки - Коннекторы - свой коннектор. Имя - xReels, адрес - из прошлого шага.",
            action: "link",
            link: "Открыть настройки Claude",
          },
          {
            title: "Разреши доступ в окне xReels",
            text: "После Add откроется наше окно: вставь ключ из этого раздела или подтверди вход. Дальше пиши задачи прямо в чат Claude.",
            action: "key",
          },
        ],
      },
      chatgpt: {
        name: "ChatGPT",
        how: "Свой MCP-сервер, вход OAuth",
        time: "около минуты",
        steps: [
          {
            title: "Создать новый плагин",
            text: "Открой ChatGPT и создай новый плагин.",
            action: "link",
            link: "Открыть настройки ChatGPT",
          },
          {
            title: "Вставь адрес сервера",
            text: "Вставь адрес https://xreels.one/mcp. Ключ вводить не нужно.",
            action: "url",
          },
          {
            title: "Нажми «Подключиться»",
            text: "Нажми «Подключиться» и подтверди вход в окне xReels. После этого xReels доступен прямо в чате.",
            action: "none",
          },
          {
            title: "Запасной вариант - API-ключ",
            text: "Если подключиться через вход не получилось, создай API-ключ и вставь его при подключении.",
            action: "key",
          },
        ],
      },
      claudecode: {
        name: "Claude Code и Cursor",
        how: "Команда в терминале или mcp.json",
        time: "полминуты",
        steps: [
          {
            title: "Создай ключ",
            text: "Он сразу встанет в команду и в файл ниже - ничего не нужно править руками.",
            action: "key",
          },
          {
            title: "Claude Code: запусти команду в терминале",
            text: "Она добавит xReels в Claude Code. Потом просто попроси Claude Code поработать с xReels.",
            action: "command",
          },
          {
            title: "Cursor: добавь сервер в mcp.json",
            text: "В Cursor открой Settings - MCP - Add new MCP server (или файл ~/.cursor/mcp.json) и вставь этот блок. Сохрани - xReels появится в списке серверов.",
            action: "cursorJson",
          },
        ],
      },
      grok: {
        name: "Grok",
        how: "Свой MCP-сервер, ключ в заголовке",
        time: "около минуты",
        steps: [
          {
            title: "Открой Connect Apps - Добавить сервер MCP",
            text: "В Grok зайди в Connect Apps и нажми «Добавить сервер MCP» - откроется форма с тремя полями.",
            action: "link",
            link: "Открыть Grok",
          },
          {
            title: "Перенеси поля в форму",
            text: "Скопируй каждое поле в одноимённое поле Grok. Ключа ещё нет - создай его, он сразу встанет в «Значение».",
            action: "grokForm",
          },
          {
            title: "Сохрани сервер",
            text: "Нажми «Сохранить» в Grok - и управляй xReels прямо из чата Grok.",
            action: "none",
          },
        ],
      },
    } as Record<ClientId, ClientText>,
    status: {
      title: "Статус подключения",
      connected: "Подключено - последний запрос",
      none: "Не подключено - ещё не было запросов от этого клиента",
      check: "Проверить подключение",
      justNow: "только что",
      min: "мин назад",
      hours: "ч назад",
      tryIn: "Проверь в",
      tryText:
        "напиши «Покажи мой профиль xReels». Если ответ с твоей нишей - всё работает, а статус выше обновится.",
    },
    grokForm: {
      name: "Название",
      url: "URL сервера",
      headers: "Заголовки",
      key: "Ключ",
      value: "Значение",
    },
    anyClient:
      "Другой клиент с поддержкой MCP тоже подойдёт: тот же адрес и заголовок Authorization: Bearer с ключом.",
    createKey: "Создать ключ",
    createKeyFor: "Создать ключ для",
    copy: "Скопировать",
    copied: "Скопировано",
    keysTitle: "Твои API-ключи",
    keysLead:
      "Ключ даёт ассистенту доступ к разделам кабинета, которые ты выбрал. Не публикуй его; если ключ утёк - отзови его.",
    transport: "Транспорт: Streamable HTTP. Заголовок: Authorization: Bearer ТВОЙ_КЛЮЧ.",
    fullAccessNote:
      "Аккаунт подключается с полными правами. При необходимости отдельные действия можно отключить в настройках ключа.",
    writeOff:
      "Аккаунт подключается с полными правами. При необходимости отдельные действия можно отключить в настройках ключа. У каждого ключа есть переключатель «Действия»: действие проходит, только если у ключа включены действия и есть право записи на нужный раздел.",
    access: "Доступ",
    expires: "Действует до",
    noExpiry: "без срока",
    expired: "срок истёк",
    actions: "Действия",
    actionsOn: "Действия включены",
    actionsOff: "Действия выключены",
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
    title: "Connect xReels to your assistant",
    lead: "Reels, clips and media plan - right from the chat. Pick a service and we will show what to click.",
    urlLabel: "Server URL",
    listLabel: "Services",
    clients: {
      claude: {
        name: "Claude",
        how: "Connector, sign in via xReels",
        time: "about a minute",
        steps: [
          {
            title: "Grab the server URL",
            text: "You will need it in Claude. Copy it with the button in the field.",
            action: "url",
          },
          {
            title: "Add a connector in Claude",
            text: "In claude.ai: Settings - Connectors - custom connector. Name - xReels, URL - from the previous step.",
            action: "link",
            link: "Open Claude settings",
          },
          {
            title: "Allow access in the xReels window",
            text: "After Add our window opens: paste a key from this section or confirm sign-in. Then write tasks right in the Claude chat.",
            action: "key",
          },
        ],
      },
      chatgpt: {
        name: "ChatGPT",
        how: "Custom MCP server, OAuth sign-in",
        time: "about a minute",
        steps: [
          {
            title: "Create a new plugin",
            text: "Open ChatGPT and create a new plugin.",
            action: "link",
            link: "Open ChatGPT settings",
          },
          {
            title: "Paste the server URL",
            text: "Paste https://xreels.one/mcp. You do not need to enter a key.",
            action: "url",
          },
          {
            title: "Click «Connect»",
            text: "Click «Connect» and confirm sign-in in the xReels window. Then xReels works right in the chat.",
            action: "none",
          },
          {
            title: "Fallback - API key",
            text: "If signing in does not work, create an API key and paste it when connecting.",
            action: "key",
          },
        ],
      },
      claudecode: {
        name: "Claude Code and Cursor",
        how: "Terminal command or mcp.json",
        time: "half a minute",
        steps: [
          {
            title: "Create a key",
            text: "It goes straight into the command and the file below - no manual edits.",
            action: "key",
          },
          {
            title: "Claude Code: run the command in your terminal",
            text: "It adds xReels to Claude Code. Then just ask Claude Code to work with xReels.",
            action: "command",
          },
          {
            title: "Cursor: add the server to mcp.json",
            text: "In Cursor open Settings - MCP - Add new MCP server (or the file ~/.cursor/mcp.json) and paste this block. Save - xReels shows up in the server list.",
            action: "cursorJson",
          },
        ],
      },
      grok: {
        name: "Grok",
        how: "Custom MCP server, key in a header",
        time: "about a minute",
        steps: [
          {
            title: "Open Connect Apps - Add MCP server",
            text: "In Grok go to Connect Apps and click «Add MCP server» - a form with three fields opens.",
            action: "link",
            link: "Open Grok",
          },
          {
            title: "Copy the fields into the form",
            text: "Copy each field into the Grok field with the same name. No key yet - create one, it goes straight into «Value».",
            action: "grokForm",
          },
          {
            title: "Save the server",
            text: "Click «Save» in Grok - and manage xReels right from the Grok chat.",
            action: "none",
          },
        ],
      },
    } as Record<ClientId, ClientText>,
    status: {
      title: "Connection status",
      connected: "Connected - last request",
      none: "Not connected - no requests from this client yet",
      check: "Check connection",
      justNow: "just now",
      min: "min ago",
      hours: "h ago",
      tryIn: "Check in",
      tryText:
        "write «Show my xReels profile». If the answer mentions your niche, everything works and the status above updates.",
    },
    grokForm: { name: "Name", url: "Server URL", headers: "Headers", key: "Key", value: "Value" },
    anyClient:
      "Any other MCP client works too: same URL and an Authorization: Bearer header with your key.",
    createKey: "Create key",
    createKeyFor: "Create key for",
    copy: "Copy",
    copied: "Copied",
    keysTitle: "Your API keys",
    keysLead:
      "A key gives the assistant access to the sections you choose. Do not share it; if a key leaks, revoke it.",
    transport: "Transport: Streamable HTTP. Header: Authorization: Bearer YOUR_KEY.",
    fullAccessNote:
      "The account connects with full access. If needed, you can turn off individual actions in the key settings.",
    writeOff:
      "The account connects with full access. If needed, you can turn off individual actions in the key settings. Each key has an Actions switch: an action runs only if the key has actions on and write access to that section.",
    access: "Access",
    expires: "Valid until",
    noExpiry: "no expiry",
    expired: "expired",
    actions: "Actions",
    actionsOn: "Actions on",
    actionsOff: "Actions off",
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

/** Блок для ~/.cursor/mcp.json. */
export function cursorConfig(key: string): string {
  return JSON.stringify(
    {
      mcpServers: { xreels: { url: MCP_SERVER_URL, headers: { Authorization: `Bearer ${key}` } } },
    },
    null,
    2,
  );
}

/** Кнопка-иконка копирования внутри поля. */
function CopyIcon({
  text,
  label,
  done,
  testId,
}: {
  text: string;
  label: string;
  done: string;
  testId?: string;
}) {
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
      {ok ? (
        <Check className="size-4" aria-hidden="true" />
      ) : (
        <Copy className="size-4" aria-hidden="true" />
      )}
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
      {ok ? (
        <Check className="size-4" aria-hidden="true" />
      ) : (
        <Copy className="size-4" aria-hidden="true" />
      )}
      <span className={compact ? "sr-only sm:not-sr-only" : undefined}>{ok ? done : label}</span>
    </Button>
  );
}

const card = "min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5 dark:bg-muted";
const code =
  "min-w-0 whitespace-pre-wrap rounded-xl bg-muted px-3 py-2 font-mono text-[12.5px] leading-relaxed text-foreground [overflow-wrap:anywhere]";

function fmtDate(iso: string, lang: "ru" | "en") {
  return new Date(iso).toLocaleDateString(lang === "en" ? "en-GB" : "ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function McpConnect() {
  const { lang: rawLang } = useLang();
  const lang = rawLang === "en" ? "en" : "ru";
  const c = COPY[lang];
  const [client, setClient] = useState<ClientId>("grok");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [keys, setKeys] = useState<ApiKeyItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  // Ключ из окна «Создать ключ»: показываем один раз над списком.
  const [listFresh, setListFresh] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // Статус по каждому клиенту отдельно: только реальные обращения этого клиента к /mcp.
  const [clientUsage, setClientUsage] = useState<Partial<Record<McpUsageClient, string>>>({});

  useEffect(() => {
    let alive = true;
    listApiKeys()
      .then((res) => {
        if (!alive) return;
        setKeys(res.keys);
        if (!res.ok && res.error) setError(res.error);
      })
      .catch(() => alive && setKeys([]));
    getMcpStatus({ data: { live: false } })
      .then((st) => {
        if (alive && st.ok) setClientUsage(st.clients ?? {});
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  /** «Проверить подключение»: заново читаем ключи - сервер пишет last_used_at на каждый запрос (и по ключу, и по OAuth-токену). */
  async function checkConnection() {
    if (checking) return;
    setChecking(true);
    try {
      const [res, st] = await Promise.all([
        listApiKeys(),
        getMcpStatus({ data: { live: false } }).catch(() => null),
      ]);
      if (res.ok) setKeys(res.keys);
      if (st?.ok) setClientUsage(st.clients ?? {});
      setNow(Date.now());
    } catch {
      /* статус останется прежним */
    } finally {
      setChecking(false);
    }
  }

  const lastUsed = clientUsage[client] ?? null;
  // Клиент уже подключён (есть его реальное обращение) - кнопки подключения в шагах не показываем.
  const connected = Boolean(lastUsed);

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
      window.setTimeout(
        () =>
          document
            .getElementById("mcp-fresh")
            ?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
        50,
      );
    } catch {
      setError(
        lang === "en"
          ? "Could not create a key. Try again."
          : "Не получилось создать ключ. Попробуй ещё раз.",
      );
    } finally {
      setBusy(false);
    }
  }

  /** Окно «Создать ключ»: права по разделам и срок. */
  async function createFromDialog(input: NewKeyInput) {
    if (busy) return;
    setBusy(true);
    setDialogError(null);
    try {
      const res = await createApiKey({ data: input });
      if (!res.ok) {
        setDialogError(res.error);
        return;
      }
      setDialogOpen(false);
      setListFresh(res.key);
      setKeys((k) => [res.item, ...(k ?? [])]);
    } catch {
      setDialogError(
        lang === "en"
          ? "Could not create a key. Try again."
          : "Не получилось создать ключ. Попробуй ещё раз.",
      );
    } finally {
      setBusy(false);
    }
  }

  /** Переключатель «Действия»: сохраняем на сервере, при ошибке возвращаем как было. */
  async function toggleActions(id: string, enabled: boolean) {
    setError(null);
    setKeys((k) => (k ?? []).map((x) => (x.id === id ? { ...x, actionsEnabled: enabled } : x)));
    const res = await setApiKeyActions({ data: { id, enabled } }).catch(() => ({
      ok: false,
      error: undefined,
    }));
    if (!res.ok) {
      setKeys((k) => (k ?? []).map((x) => (x.id === id ? { ...x, actionsEnabled: !enabled } : x)));
      setError(
        res.error ??
          (lang === "en"
            ? "Could not save the Actions switch."
            : "Не получилось сохранить переключатель «Действия»."),
      );
    }
  }

  async function revoke(id: string) {
    setError(null);
    const res = await revokeApiKey({ data: { id } }).catch(() => ({ ok: false, error: undefined }));
    setConfirmId(null);
    if (!res.ok) {
      setError(
        res.error ?? (lang === "en" ? "Could not revoke the key." : "Не получилось отозвать ключ."),
      );
      return;
    }
    setKeys((k) => (k ?? []).filter((x) => x.id !== id));
  }

  const snippet = mcpSnippet(fresh ?? KEY_PLACEHOLDER[lang]);
  const active = c.clients[client];
  const ActiveIcon = CLIENT_ICON[client];

  function keyButton() {
    return (
      <Button
        type="button"
        variant="hero"
        onClick={() => void create()}
        disabled={busy}
        className="h-11 rounded-xl px-5"
        data-testid="mcp-create-key"
      >
        {busy ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <KeyRound className="size-4" aria-hidden="true" />
        )}
        {`${c.createKeyFor} ${active.name}`}
      </Button>
    );
  }

  function action(step: StepText) {
    if (step.action === "none") return null;
    if (step.action === "grokForm") {
      const f = c.grokForm;
      const value = `Bearer ${fresh ?? KEY_PLACEHOLDER[lang]}`;
      return (
        <div
          className="min-w-0 space-y-3 rounded-xl border border-border bg-muted/60 p-3 dark:bg-[#2a2a2a]"
          data-testid="mcp-grok-form"
        >
          <FormField label={f.name} value={GROK_SERVER_NAME} testId="mcp-grok-name" c={c} />
          <FormField label={f.url} value={MCP_SERVER_URL} testId="mcp-grok-url" c={c} />
          <div className="min-w-0">
            <p className="mb-1 text-[12.5px] font-medium text-muted-foreground">{f.headers}</p>
            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <FormField label={f.key} value="Authorization" testId="mcp-grok-key" c={c} small />
              <FormField
                label={f.value}
                value={value}
                testId="mcp-grok-value"
                c={c}
                small
                dim={!fresh}
              />
            </div>
          </div>
          {fresh ? (
            <div
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
              data-testid="api-key-fresh"
            >
              <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-muted-foreground">
                {c.newKeyHint}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-full"
                onClick={() => setFresh(null)}
              >
                {c.hide}
              </Button>
            </div>
          ) : connected ? null : (
            keyButton()
          )}
        </div>
      );
    }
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
    if (step.action === "cursorJson") {
      const cfg = cursorConfig(fresh ?? KEY_PLACEHOLDER[lang]);
      return (
        <div className={cn(field, "h-auto items-start py-1")}>
          <pre
            className="min-w-0 flex-1 overflow-x-auto whitespace-pre py-2 font-mono text-[12.5px] leading-relaxed"
            data-testid="mcp-cursor-json"
          >
            {cfg}
          </pre>
          <CopyIcon text={cfg} label={c.copy} done={c.copied} testId="mcp-copy-cursor" />
        </div>
      );
    }
    if (step.action === "command") {
      return (
        <div className={cn(field, "h-auto items-start py-1")}>
          <pre
            className="min-w-0 flex-1 overflow-x-auto whitespace-pre py-2 font-mono text-[12.5px] leading-relaxed"
            data-testid="mcp-snippet"
          >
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
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-1 text-[14px] font-semibold text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground"
          data-testid="mcp-open-client"
        >
          {step.link}
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </a>
      );
    }
    return keyButton();
  }

  return (
    <div
      className="mx-auto w-full min-w-0 max-w-[1000px] space-y-4 overflow-x-hidden"
      data-testid="mcp-section"
    >
      <header
        className={cn(
          card,
          "flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between",
        )}
        data-testid="mcp-hero"
      >
        <div className="min-w-0">
          <h2
            id="mcp-title"
            className="text-[20px] font-bold leading-tight tracking-tight sm:text-[22px]"
          >
            {c.title}
          </h2>
          <p className="mt-1.5 max-w-[460px] text-[14px] leading-snug text-muted-foreground">
            {c.lead}
          </p>
        </div>
        <div className="min-w-0 md:w-[300px] md:shrink-0">
          <p className="mb-1 text-[12px] font-medium uppercase tracking-wide text-muted-foreground">
            {c.urlLabel}
          </p>
          <div className={field}>
            <code className="min-w-0 flex-1 truncate font-mono text-[13px]">{MCP_SERVER_URL}</code>
            <CopyIcon
              text={MCP_SERVER_URL}
              label={c.copy}
              done={c.copied}
              testId="mcp-copy-url-top"
            />
          </div>
        </div>
      </header>

      <section
        className="grid min-w-0 gap-4 md:grid-cols-[280px_minmax(0,1fr)]"
        aria-labelledby="mcp-title"
        data-testid="mcp-card"
      >
        <div
          role="tablist"
          aria-label={c.listLabel}
          aria-orientation="vertical"
          className="grid min-w-0 grid-cols-2 gap-2 md:grid-cols-1 md:content-start"
        >
          {CLIENTS.map((id) => {
            const Icon = CLIENT_ICON[id];
            const on = client === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                data-testid={`mcp-tab-${id}`}
                onClick={() => setClient(id)}
                className={cn(
                  "flex min-w-0 items-center gap-3 rounded-xl border p-2.5 text-left transition-colors",
                  on
                    ? "border-foreground/70 bg-card dark:bg-muted"
                    : "border-border bg-transparent hover:bg-muted/60",
                )}
              >
                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted dark:bg-[#2a2a2a]">
                  <Icon className="size-5 text-foreground" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">
                    {c.clients[id].name}
                  </span>
                  <span className="hidden text-[12px] leading-snug text-muted-foreground sm:block">
                    {c.clients[id].how}
                  </span>
                </span>
                {on && <Check className="hidden size-4 shrink-0 md:block" aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" className={cn(card, "min-w-0")} data-testid="mcp-panel">
          <div className="flex min-w-0 items-center gap-3 border-b border-border pb-4">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted dark:bg-[#2a2a2a]">
              <ActiveIcon className="size-5 text-foreground" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-semibold">{active.name}</p>
              <p className="text-[13px] leading-snug text-muted-foreground">{active.how}</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[12px] text-muted-foreground dark:bg-[#2a2a2a]">
              <Clock3 className="size-3.5" aria-hidden="true" />
              {active.time}
            </span>
          </div>

          <ol className="relative mt-4 min-w-0" data-testid="mcp-steps">
            {active.steps.map((step, i) => {
              const last = i === active.steps.length - 1;
              return (
                <li
                  key={`${client}-${i}`}
                  className="relative flex min-w-0 gap-3.5 pb-6 last:pb-0"
                  data-testid="mcp-step"
                >
                  {!last && (
                    <span
                      className="absolute bottom-0 left-[13px] top-8 w-px bg-border"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-[13px] font-semibold text-background">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p className="text-[15px] font-semibold leading-snug">{step.title}</p>
                    <p className="mt-1 text-[13.5px] leading-snug text-muted-foreground">
                      {step.text}
                    </p>
                    {step.action !== "none" &&
                      !(connected && (step.action === "key" || step.action === "link")) && (
                        <div className="mt-2.5 min-w-0">{action(step)}</div>
                      )}
                    {step.action === "key" && fresh && (
                      <div
                        id="mcp-fresh"
                        className="mt-3 min-w-0 scroll-mt-20 rounded-xl border border-border bg-muted p-3 dark:bg-[#2a2a2a]"
                        data-testid="api-key-fresh"
                      >
                        <p className="text-[14px] font-semibold">{c.newKeyTitle}</p>
                        <p className="mt-0.5 text-[13px] text-muted-foreground">{c.newKeyHint}</p>
                        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
                          <code
                            className={cn(code, "flex-1 bg-background")}
                            data-testid="api-key-value"
                          >
                            {fresh}
                          </code>
                          <CopyButton
                            text={fresh}
                            label={c.copy}
                            done={c.copied}
                            testId="api-key-copy"
                          />
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="mt-2 rounded-full"
                          onClick={() => setFresh(null)}
                        >
                          {c.hide}
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          <div
            className="mt-5 min-w-0 rounded-xl border border-border p-3"
            data-testid="mcp-status"
          >
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <p
                className="flex min-w-0 items-center gap-2 text-[14px] font-medium"
                data-testid="mcp-status-text"
              >
                <span
                  className={cn(
                    "inline-block size-2 shrink-0 rounded-full",
                    lastUsed ? "bg-emerald-500" : "bg-muted-foreground/50",
                  )}
                  aria-hidden="true"
                />
                <span className="min-w-0">
                  {lastUsed
                    ? `${c.status.connected} ${ago(lastUsed, now, c.status)}`
                    : c.status.none}
                </span>
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => void checkConnection()}
                disabled={checking}
                data-testid="mcp-check"
              >
                <RefreshCw
                  className={cn("size-3.5", checking && "animate-spin")}
                  aria-hidden="true"
                />
                {c.status.check}
              </Button>
            </div>
            <p
              className="mt-2 text-[13px] leading-snug text-muted-foreground"
              data-testid="mcp-try"
            >
              {`${c.status.tryIn} ${active.name}: ${c.status.tryText}`}
            </p>
          </div>

          <p
            className="mt-4 border-t border-border pt-4 text-[12.5px] leading-snug text-muted-foreground"
            data-testid="mcp-any-client"
          >
            {c.anyClient}
          </p>
        </div>
      </section>

      <section
        id="mcp-keys"
        className={cn(card, "scroll-mt-20")}
        aria-labelledby="mcp-keys-title"
        data-testid="api-keys"
      >
        <h2 id="mcp-keys-title" className="text-[17px] font-semibold">
          {c.keysTitle}
        </h2>
        <p className="mt-1.5 text-[14px] leading-snug text-muted-foreground">{c.keysLead}</p>

        <p
          className="mt-2 text-[12.5px] leading-snug text-muted-foreground"
          data-testid="mcp-transport"
        >
          {c.transport}
        </p>
        <p
          className="mt-1 text-[12.5px] leading-snug text-muted-foreground"
          data-testid="mcp-write-off"
        >
          {c.writeOff}
        </p>
        <div className="mt-4 flex min-w-0 flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-10 rounded-full px-4"
            disabled={busy}
            onClick={() => {
              setDialogError(null);
              setDialogOpen(true);
            }}
            data-testid="api-key-create"
          >
            <KeyRound className="size-4" aria-hidden="true" />
            {c.createKey}
          </Button>
        </div>
        <McpKeyDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          onCreate={(input) => void createFromDialog(input)}
          busy={busy}
          error={dialogError}
          lang={lang}
        />
        {listFresh && (
          <div
            className="mt-3 min-w-0 rounded-xl border border-border bg-muted p-3 dark:bg-[#2a2a2a]"
            data-testid="api-key-fresh-list"
          >
            <p className="text-[14px] font-semibold">{c.newKeyTitle}</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">{c.newKeyHint}</p>
            <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
              <code className={cn(code, "flex-1 bg-background")} data-testid="api-key-list-value">
                {listFresh}
              </code>
              <CopyButton
                text={listFresh}
                label={c.copy}
                done={c.copied}
                testId="api-key-list-copy"
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-2 rounded-full"
              onClick={() => setListFresh(null)}
            >
              {c.hide}
            </Button>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        )}

        <ul className="mt-4 divide-y divide-border" data-testid="api-key-list">
          {keys === null && <li className="py-3 text-[14px] text-muted-foreground">{c.loading}</li>}
          {keys?.length === 0 && (
            <li className="py-3 text-[14px] text-muted-foreground">{c.empty}</li>
          )}
          {keys?.map((k) => (
            <li
              key={k.id}
              className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3"
              data-testid="api-key-item"
            >
              <div className="min-w-0">
                <p className="truncate text-[14px] font-medium">{k.name || "MCP"}</p>
                <p className="text-[12.5px] text-muted-foreground">
                  <span className="font-mono">{k.prefix}…</span> · {c.created}{" "}
                  {fmtDate(k.createdAt, lang)} ·{" "}
                  {k.lastUsedAt ? `${c.lastUsed} ${fmtDate(k.lastUsedAt, lang)}` : c.never} ·{" "}
                  <span data-testid="api-key-expiry">
                    {k.expiresAt
                      ? isExpired(k.expiresAt)
                        ? c.expired
                        : `${c.expires} ${fmtDate(k.expiresAt, lang)}`
                      : c.noExpiry}
                  </span>
                </p>
                <p
                  className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground [overflow-wrap:anywhere]"
                  data-testid="api-key-scopes-text"
                >
                  {c.access}: {scopesSummary(normalizeScopes(k.scopes ?? null), lang)}
                </p>
                <p
                  className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground"
                  data-testid="api-key-full-access-note"
                >
                  {c.fullAccessNote}
                </p>
              </div>
              {confirmId !== k.id && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(k.actionsEnabled)}
                  aria-label={`${c.actions}: ${k.name || "MCP"}`}
                  onClick={() => void toggleActions(k.id, !k.actionsEnabled)}
                  data-testid="api-key-actions"
                  className="inline-flex shrink-0 items-center gap-2 rounded-full px-1 py-1 text-[13px] text-muted-foreground hover:text-foreground"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors",
                      k.actionsEnabled
                        ? "border-foreground bg-foreground"
                        : "border-border bg-muted dark:bg-[#2a2a2a]",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-block size-4 rounded-full transition-transform",
                        k.actionsEnabled
                          ? "translate-x-[18px] bg-background"
                          : "translate-x-[3px] bg-muted-foreground",
                      )}
                    />
                  </span>
                  <span className={cn(k.actionsEnabled && "text-foreground")}>{c.actions}</span>
                </button>
              )}
              {confirmId === k.id ? (
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="text-[13px] text-muted-foreground">{c.revokeConfirm}</span>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="rounded-full"
                    onClick={() => void revoke(k.id)}
                    data-testid="api-key-revoke-yes"
                  >
                    {c.revokeYes}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="rounded-full"
                    onClick={() => setConfirmId(null)}
                  >
                    {c.cancel}
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onClick={() => setConfirmId(k.id)}
                  data-testid="api-key-revoke"
                >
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

/** Имя сервера для формы «Добавить сервер MCP» в Grok. */
export const GROK_SERVER_NAME = "xreels";

/** Поле «как в форме»: подпись и поле ввода только для чтения (можно выделить) с копированием. */
function FormField({
  label,
  value,
  testId,
  c,
  small = false,
  dim = false,
}: {
  label: string;
  value: string;
  testId: string;
  c: { copy: string; copied: string };
  small?: boolean;
  dim?: boolean;
}) {
  return (
    <label className="block min-w-0">
      <span
        className={cn(
          "mb-1 block font-medium text-muted-foreground",
          small ? "text-[12px]" : "text-[12.5px]",
        )}
      >
        {label}
      </span>
      <span className={field}>
        <input
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className={cn(
            "min-w-0 flex-1 bg-transparent font-mono text-[13px] outline-none",
            dim && "text-muted-foreground",
          )}
          data-testid={testId}
          aria-label={label}
        />
        <CopyIcon text={value} label={c.copy} done={c.copied} testId={`${testId}-copy`} />
      </span>
    </label>
  );
}

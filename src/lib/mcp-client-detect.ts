/**
 * Какой ИИ-клиент обратился к /mcp (раздел «Подключить MCP», статус по каждому клиенту).
 * Источники, по порядку доверия:
 *  1. OAuth-клиент токена xro_ - его redirect_uri (grok.com, claude.ai, chatgpt.com), затем client_name;
 *  2. clientInfo.name из запроса initialize;
 *  3. User-Agent запроса.
 * Если ни один источник не назвал клиента - null: такой запрос не делает ни одну вкладку «Подключено».
 */
export const MCP_CLIENT_IDS = ["claude", "chatgpt", "claudecode", "grok"] as const;
export type McpClientId = (typeof MCP_CLIENT_IDS)[number];
/** Запись в mcp_client_usage: известный клиент или «другой» (для бейджа в чате). */
export type McpUsageClient = McpClientId | "other";

export const MCP_CLIENT_LABEL: Record<McpUsageClient, string> = {
  claude: "Claude",
  chatgpt: "ChatGPT",
  claudecode: "Claude Code",
  grok: "Grok",
  other: "Другой клиент",
};

function hostOf(uri: string): string {
  try {
    return new URL(uri).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function fromName(text: string): McpClientId | null {
  const s = text.toLowerCase();
  if (/claude[\s_-]?code/.test(s)) return "claudecode";
  if (/grok/.test(s)) return "grok";
  if (/chatgpt|openai/.test(s)) return "chatgpt";
  if (/claude|anthropic/.test(s)) return "claude";
  return null;
}

/** OAuth-клиент (динамическая регистрация 0071): redirect_uri важнее имени, имя клиент пишет сам. */
export function clientFromOauth(client: { client_name?: string | null; redirect_uris?: readonly string[] | null }): McpClientId | null {
  for (const uri of client.redirect_uris ?? []) {
    const h = hostOf(uri);
    if (hostIs(h, "grok.com") || hostIs(h, "x.ai")) return "grok";
    if (hostIs(h, "chatgpt.com") || hostIs(h, "openai.com")) return "chatgpt";
    if (hostIs(h, "claude.ai") || hostIs(h, "claude.com") || hostIs(h, "anthropic.com")) return "claude";
  }
  return fromName(client.client_name ?? "");
}

export function clientFromClientInfo(name: unknown): McpClientId | null {
  return typeof name === "string" ? fromName(name) : null;
}

export function clientFromUserAgent(ua: string | null | undefined): McpClientId | null {
  return ua ? fromName(ua) : null;
}

/** clientInfo.name из тела запроса /mcp (одно сообщение или пачка). */
export function initializeClientInfo(body: unknown): string | null {
  const list = Array.isArray(body) ? body : [body];
  for (const m of list) {
    if (!m || typeof m !== "object") continue;
    const msg = m as { method?: unknown; params?: { clientInfo?: { name?: unknown } } };
    if (msg.method !== "initialize") continue;
    const name = msg.params?.clientInfo?.name;
    if (typeof name === "string" && name.trim()) return name.trim().slice(0, 80);
  }
  return null;
}

export function resolveMcpClient(input: {
  oauth?: { client_name?: string | null; redirect_uris?: readonly string[] | null } | null;
  clientInfoName?: string | null;
  userAgent?: string | null;
}): { client: McpClientId; by: "oauth" | "clientInfo" | "user-agent" } | null {
  if (input.oauth) {
    const c = clientFromOauth(input.oauth);
    if (c) return { client: c, by: "oauth" };
  }
  const ci = clientFromClientInfo(input.clientInfoName);
  if (ci) return { client: ci, by: "clientInfo" };
  const ua = clientFromUserAgent(input.userAgent);
  if (ua) return { client: ua, by: "user-agent" };
  return null;
}

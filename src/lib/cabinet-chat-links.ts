/** Разделы меню, на которые помощник может дать ссылку из чата. */
export const CHAT_SECTION_IDS = [
  "chat",
  "studio",
  "content",
  "mediaplan",
  "stats",
  "socials",
  "keywords",
  "subscription",
  "referral",
  "unpack",
  "mcp",
  "modules",
  "trends",
] as const;

export type ChatSectionId = (typeof CHAT_SECTION_IDS)[number];

const SECTION_SET = new Set<string>(CHAT_SECTION_IDS);

/** Другие имена, которые модель может подставить вместо канонического id. */
const SECTION_ALIASES: Record<string, ChatSectionId> = {
  start: "studio",
  reels: "studio",
  // «Цех» - вкладка «Производство» в «Моём контенте» (1.437).
  production: "studio",
  workshop: "studio",
  ceh: "studio",
  trend: "trends",
  trending: "trends",
  archive: "content",
  library: "content",
  calendar: "mediaplan",
  statistics: "stats",
  social: "socials",
  direction: "unpack",
  niche: "unpack",
  focus: "unpack",
  codewords: "keywords",
  "code-words": "keywords",
  plan: "subscription",
  invite: "referral",
  unpacking: "unpack",
  onboarding: "unpack",
  // «Режимы» убраны (1.186): режим и музыка выбираются у каждого ролика в «Цехе».
  profile: "studio",
  modes: "studio",
  api: "mcp",
  "api-keys": "mcp",
};

export function isChatSectionId(value: unknown): value is ChatSectionId {
  return typeof value === "string" && SECTION_SET.has(value);
}

export function resolveChatSectionId(raw: string): ChatSectionId | null {
  const key = raw.trim().toLowerCase();
  if (isChatSectionId(key)) return key;
  return SECTION_ALIASES[key] ?? null;
}

export type ChatTextPart =
  | { type: "text"; value: string }
  | { type: "link"; id: ChatSectionId; label: string };

/**
 * Ссылка в ответе помощника: [Подписка](cabinet:subscription)
 * или [Медиаплан](/cabinet?section=mediaplan).
 */
const SECTION_LINK_RE =
  /\[([^\]]+)\]\((?:cabinet:|\/cabinet\?section=)([a-z0-9_-]+)\)/gi;

export function splitChatSectionLinks(text: string): ChatTextPart[] {
  const parts: ChatTextPart[] = [];
  const re = new RegExp(SECTION_LINK_RE.source, "gi");
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const id = resolveChatSectionId(match[2] ?? "");
    const start = match.index;
    if (start > last) parts.push({ type: "text", value: text.slice(last, start) });
    if (id) {
      const label = (match[1] ?? "").trim() || id;
      parts.push({ type: "link", id, label });
    } else {
      parts.push({ type: "text", value: match[0] ?? "" });
    }
    last = start + match[0].length;
  }
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) });
  if (parts.length === 0) parts.push({ type: "text", value: text });
  const merged: ChatTextPart[] = [];
  for (const part of parts) {
    const prev = merged.at(-1);
    if (part.type === "text" && prev?.type === "text") prev.value += part.value;
    else merged.push(part);
  }
  return merged;
}

export function hasChatSectionLink(text: string): boolean {
  return splitChatSectionLinks(text).some((part) => part.type === "link");
}

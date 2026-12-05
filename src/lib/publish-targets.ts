/** Сети, в которые кабинет умеет публиковать через Zernio. */
export const PUBLISH_NETWORKS = ["instagram", "tiktok", "facebook"] as const;
export type PublishNetwork = (typeof PUBLISH_NETWORKS)[number];

export type NetworkConnection = { username: string } | null;
/** facebook необязателен: автопубликация по расписанию и старые места знают только Instagram и TikTok. */
export type ConnectedNetworks = { instagram: NetworkConnection; tiktok: NetworkConnection; facebook?: NetworkConnection };

export function isPublishNetwork(value: unknown): value is PublishNetwork {
  return value === "instagram" || value === "tiktok" || value === "facebook";
}

/** По умолчанию публикуем во все подключённые сети. */
export function defaultPublishTargets(connected: ConnectedNetworks): PublishNetwork[] {
  return PUBLISH_NETWORKS.filter((network) => Boolean(connected[network] ?? null));
}

/**
 * Собирает аккаунты Zernio только из запрошенных и реально подключённых сетей.
 * Чужие id сюда не попадают: берём только то, что лежит в профиле пользователя.
 */
export function resolvePublishAccounts(
  requested: PublishNetwork[],
  ids: Partial<Record<PublishNetwork, string | null | undefined>>,
): { platform: PublishNetwork; id: string }[] {
  const seen = new Set<PublishNetwork>();
  const accounts: { platform: PublishNetwork; id: string }[] = [];
  for (const network of requested) {
    if (!isPublishNetwork(network) || seen.has(network)) continue;
    seen.add(network);
    const id = (ids[network] ?? "").trim();
    if (id) accounts.push({ platform: network, id });
  }
  return accounts;
}

/** Сводный статус: ролик ещё не ушёл целиком в Zernio. Для сетей смотри availablePublishTargets. */
export function canPublishItem(publishStatus: string): boolean {
  return publishStatus !== "published" && publishStatus !== "scheduled" && publishStatus !== "publishing";
}

/** Будущий слот - ставим в расписание, иначе публикуем сразу. */
export function publishModeForItem(scheduledFor: string, nowMs: number): "now" | "schedule" {
  return Date.parse(scheduledFor) > nowMs ? "schedule" : "now";
}

export function publishIdempotencyKey(
  outputId: string,
  when: string | undefined,
  platforms: PublishNetwork[],
  audioId?: string | null,
  /** Пробный ролик Instagram: другой ключ, чтобы смена режима не вернула старый пост. */
  trialGraduation?: "MANUAL" | "SS_PERFORMANCE" | null,
  /** Не основные аккаунты (0046): свой ключ на каждый пост, иначе Zernio вернёт первый. */
  extraAccountIds?: string[] | null,
  /** «Reels» (shareToFeed: false): другой пост, чем «Основная лента», свой ключ. */
  reelsOnly?: boolean,
): string {
  const extra = extraAccountIds?.length ? `-a${[...extraAccountIds].sort().join(",")}` : "";
  const base = `${outputId}-${when ?? "now"}-${[...platforms].sort().join(",")}${extra}`;
  const withAudio = audioId ? `${base}-m${audioId}` : base;
  if (reelsOnly) return `${withAudio}-rt`;
  return trialGraduation ? `${withAudio}-t${trialGraduation === "MANUAL" ? "m" : "a"}` : withAudio;
}

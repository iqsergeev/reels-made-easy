/** Сети, в которые кабинет умеет публиковать через Zernio. */
export const PUBLISH_NETWORKS = ["instagram", "tiktok"] as const;
export type PublishNetwork = (typeof PUBLISH_NETWORKS)[number];

export type NetworkConnection = { username: string } | null;
export type ConnectedNetworks = Record<PublishNetwork, NetworkConnection>;

export function isPublishNetwork(value: unknown): value is PublishNetwork {
  return value === "instagram" || value === "tiktok";
}

/** По умолчанию публикуем во все подключённые сети. */
export function defaultPublishTargets(connected: ConnectedNetworks): PublishNetwork[] {
  return PUBLISH_NETWORKS.filter((network) => Boolean(connected[network]));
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
): string {
  const base = `${outputId}-${when ?? "now"}-${[...platforms].sort().join(",")}`;
  return audioId ? `${base}-m${audioId}` : base;
}

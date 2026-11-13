/** Zernio API: публикация роликов в подключённый TikTok или Instagram. */
const BASE = "https://zernio.com/api/v1";

type Account = { _id?: string; id?: string; platform?: string; isActive?: boolean; enabled?: boolean; status?: string };

async function call(key: string, path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(`Zernio ${path} ${res.status}: ${String(body["error"] ?? "")}`);
  return body;
}

/** Пока аккаунты одни на всех: первый активный TikTok или Instagram. */
export async function firstAccount(key: string): Promise<{ id: string; platform: string } | null> {
  const body = await call(key, "/accounts?platforms=tiktok,instagram&status=connected");
  const list = (body["accounts"] as Account[] | undefined) ?? [];
  const acc = list.find(
    (a) => (a.platform === "tiktok" || a.platform === "instagram") && a.isActive !== false && a.enabled !== false,
  );
  const id = acc?._id ?? acc?.id;
  return acc && id ? { id, platform: acc.platform! } : null;
}

export async function createVideoPost(
  key: string,
  p: { account: { id: string; platform: string }; videoUrl: string; caption: string; scheduledFor?: string | undefined; idempotencyKey: string },
): Promise<{ id: string; status: string }> {
  const body = await call(key, "/posts", {
    method: "POST",
    headers: { "Idempotency-Key": p.idempotencyKey },
    body: JSON.stringify({
      content: p.caption,
      mediaItems: [{ type: "video", url: p.videoUrl }],
      platforms: [{ platform: p.account.platform, accountId: p.account.id }],
      ...(p.scheduledFor ? { scheduledFor: p.scheduledFor } : { publishNow: true }),
    }),
  });
  const post = body["post"] as { _id?: string; status?: string } | undefined;
  if (!post?._id) throw new Error("Zernio returned no post id");
  return { id: post._id, status: post.status ?? "" };
}

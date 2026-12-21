/**
 * Долгосрочная память OKI на сервере: чтение, запись с дедупликацией и лимитом, извлечение фактов
 * моделью после ответа (только платным, проверка на сервере) и блок памяти для промпта.
 * Логика без сети - oki-memory.ts.
 */
import {
  OKI_MEMORY_INPUT_MAX,
  OKI_MEMORY_JSON_SCHEMA,
  extractionInstructions,
  isOkiMemoryKind,
  mayContainSelfFacts,
  memoryPromptBlock,
  normFact,
  parseExtracted,
  planMemoryUpdate,
  type OkiMemoryFact,
} from "./oki-memory";

const EXTRACT_MODEL = "openai/gpt-5.4-mini" as const;

type Q = {
  data: unknown;
  error: { message?: string } | null;
};
// Таблица oki_memory (миграция 0088) ещё не в сгенерированных типах - узкий интерфейс клиента.
type Db = {
  from(t: string): any;
};

async function admin(): Promise<Db> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Db;
}

function mapMemoryRows(data: unknown): OkiMemoryFact[] {
  return ((data ?? []) as { id: string; kind: string; text: string; updated_at: string }[])
    .filter((r) => isOkiMemoryKind(r.kind) && r.text)
    .map((r) => ({ id: r.id, kind: r.kind as OkiMemoryFact["kind"], text: r.text, updatedAt: r.updated_at }));
}

export async function loadMemoryFacts(
  userId: string,
  db?: Db,
  accountId?: string | null,
): Promise<OkiMemoryFact[]> {
  try {
    const client = db ?? (await admin());
    const normAccount = typeof accountId === "string" && accountId.trim() ? accountId.trim() : null;
    if (normAccount) {
      const scoped = (await client
        .from("oki_memory")
        .select("id, kind, text, updated_at")
        .eq("user_id", userId)
        .eq("account_id", normAccount)
        .order("updated_at", { ascending: false })
        .limit(100)) as Q;
      if (!scoped.error) {
        const items = mapMemoryRows(scoped.data);
        if (items.length > 0) return items;
        // Если это первый подключённый аккаунт и своих фактов ещё нет - подхватываем общую базу экспертности.
        const { resolveFirstAccountId } = await import("./author-unpack.server");
        const firstId = await resolveFirstAccountId(userId);
        if (firstId && firstId !== normAccount) return [];
        const baseRes = (await client
          .from("oki_memory")
          .select("id, kind, text, updated_at")
          .eq("user_id", userId)
          .is("account_id", null)
          .order("updated_at", { ascending: false })
          .limit(100)) as Q;
        return baseRes.error ? [] : mapMemoryRows(baseRes.data);
      }
    } else if (accountId === null) {
      const baseRes = (await client
        .from("oki_memory")
        .select("id, kind, text, updated_at")
        .eq("user_id", userId)
        .is("account_id", null)
        .order("updated_at", { ascending: false })
        .limit(100)) as Q;
      if (!baseRes.error) return mapMemoryRows(baseRes.data);
    }
    const res = (await client
      .from("oki_memory")
      .select("id, kind, text, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(100)) as Q;
    if (res.error) return [];
    return mapMemoryRows(res.data);
  } catch {
    return [];
  }
}

const clip = (s: unknown, n = 140): string => {
  if (typeof s !== "string") return "";
  const t = s.replace("[уточнить]", "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, "")}…` : t;
};

/**
 * «Из профиля и действий» - без модели, на лету: ниша и бриф, «Распаковка», последние хуки,
 * какие ролики собирал, генерации в «Моём контенте». Сбой любой части - просто без неё.
 */
export async function loadDerivedMemory(userId: string, db?: Db): Promise<string[]> {
  const out: string[] = [];
  try {
    const client = db ?? (await admin());
    const [profile, author, batches, gens] = (await Promise.all([
      client
        .from("profiles")
        .select("niche, niche_subtype, about, brief_product, brief_audience, brief_tone")
        .eq("user_id", userId)
        .maybeSingle()
        .then((r: Q) => r, () => ({ data: null, error: { message: "x" } })),
      client
        .from("author_profiles")
        .select("profile, status")
        .eq("user_id", userId)
        .maybeSingle()
        .then((r: Q) => r, () => ({ data: null, error: { message: "x" } })),
      client
        .from("reel_batches")
        .select("id, kind, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(30)
        .then((r: Q) => r, () => ({ data: null, error: { message: "x" } })),
      client
        .from("generated_content")
        .select("kind")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50)
        .then((r: Q) => r, () => ({ data: null, error: { message: "x" } })),
    ])) as Q[];

    const p = (profile?.data ?? null) as Record<string, unknown> | null;
    if (p) {
      const { NICHES } = await import("./cabinet-content");
      const niche = NICHES.find((n) => n.id === p["niche"]);
      const sub = typeof p["niche_subtype"] === "string" ? p["niche_subtype"] : "";
      const subLabel = niche?.subtypes.find((s) => s.id === sub)?.prompt ?? sub;
      if (niche) out.push(`Ниша в настройках: ${niche.label}${subLabel ? `, ${subLabel}` : ""}`);
      if (clip(p["about"])) out.push(`О себе: ${clip(p["about"])}`);
      if (clip(p["brief_product"])) out.push(`Продукт: ${clip(p["brief_product"])}`);
      if (clip(p["brief_audience"])) out.push(`Аудитория: ${clip(p["brief_audience"])}`);
      if (clip(p["brief_tone"])) out.push(`Тон: ${clip(p["brief_tone"])}`);
    }

    const a = (author?.data ?? null) as { profile?: unknown } | null;
    if (a?.profile) {
      const { parseAuthorProfile } = await import("./author-unpack");
      const ap = parseAuthorProfile(a.profile);
      if (ap) {
        const add = (label: string, s: string) => {
          if (clip(s)) out.push(`${label}: ${clip(s)}`);
        };
        add("Профиль - кто он", ap.summary.text || ap.about.text);
        add("Профиль - предложение", ap.offer.text);
        add("Профиль - клиент", ap.client.text);
        add("Профиль - тон", ap.tone.text);
        const taboo = ap.taboo.map((t) => clip(t.text, 60)).filter(Boolean).slice(0, 2);
        if (taboo.length) out.push(`Профиль - табу: ${taboo.join("; ")}`);
      }
    }

    const b = ((batches?.data ?? []) as { id: string; kind?: string | null }[]).filter((x) => x.kind !== "cuts");
    if (b.length) {
      const scenario = b.filter((x) => x.kind === "scenario").length;
      out.push(
        scenario
          ? `Собирал ролики в «Контент-заводе»: ${b.length} сборок, из них сценарных - ${scenario}`
          : `Собирал ролики в «Контент-заводе»: ${b.length} сборок с хуками-заголовками`,
      );
      const outs = (await client
        .from("reel_batch_outputs")
        .select("hook_text, publish_status, created_at")
        .in(
          "batch_id",
          b.slice(0, 10).map((x) => x.id),
        )
        .order("created_at", { ascending: false })
        .limit(5)
        .then((r: Q) => r, () => ({ data: null, error: { message: "x" } }))) as Q;
      const hooks = ((outs.data ?? []) as { hook_text?: string | null }[])
        .map((o) => clip(o.hook_text, 70))
        .filter(Boolean)
        .slice(0, 3);
      if (hooks.length) out.push(`Последние хуки: ${hooks.map((h) => `«${h}»`).join(", ")}`);
    }

    const g = (gens?.data ?? []) as { kind?: string }[];
    if (g.length) {
      const by = new Map<string, number>();
      for (const x of g) if (x.kind) by.set(x.kind, (by.get(x.kind) ?? 0) + 1);
      const label: Record<string, string> = { image: "картинки", carousel: "карусели", video: "видео", avatar: "аватары" };
      const parts = [...by.entries()].map(([k, n]) => `${label[k] ?? k} - ${n}`);
      if (parts.length) out.push(`Генерации в «Моём контенте»: ${parts.join(", ")}`);
    }
  } catch {
    /* без производной памяти */
  }
  return out;
}

const cache = new Map<string, { at: number; block: Promise<string | null> }>();
const CACHE_MS = 30_000;

export function forgetMemoryCache(userId: string): void {
  for (const key of cache.keys()) {
    if (key === userId || key.startsWith(`${userId}::`)) cache.delete(key);
  }
}

/** Сжатая память для системного контекста OKI (кэш на 30 с). Сбой - null. */
export function loadMemoryBlock(userId: string, accountId?: string | null): Promise<string | null> {
  const normAccount = typeof accountId === "string" && accountId.trim() ? accountId.trim() : null;
  const cacheKey = `${userId}::${normAccount ?? "base"}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.block;
  const block = Promise.all([loadMemoryFacts(userId, undefined, normAccount), loadDerivedMemory(userId)])
    .then(([facts, derived]) => memoryPromptBlock(facts, derived))
    .catch(() => null);
  cache.set(cacheKey, { at: Date.now(), block });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return block;
}

/** Память, но не дольше ms: ответ OKI не ждёт медленную базу. */
export async function memoryBlockWithin(userId: string, ms: number, accountId?: string | null): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((r) => {
    timer = setTimeout(() => r(null), ms);
  });
  try {
    return await Promise.race([loadMemoryBlock(userId, accountId), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type MemoryDeps = {
  /** Платный или владелец (та же проверка, что у OKI). */
  allowed: (userId: string) => Promise<boolean>;
  callModel: (p: { instructions: string; input: string; userId: string }) => Promise<string>;
  db: () => Promise<Db>;
};

const realDeps: MemoryDeps = {
  allowed: async (userId) => (await (await import("./oki-gate.server")).checkOkiAccess(userId)) === null,
  callModel: async ({ instructions, input, userId }) => {
    const { callAiModelText } = await import("./ai-model-call.server");
    return callAiModelText({
      call: { surface: "responses", model: EXTRACT_MODEL },
      instructions,
      input,
      json: { name: "oki_memory", schema: OKI_MEMORY_JSON_SCHEMA as unknown as Record<string, unknown> },
      maxOutputTokens: 300,
      userId,
      kind: "oki-memory",
    });
  },
  db: admin,
};

/**
 * После ответа OKI: достать факты о человеке из его сообщения и сохранить.
 * Только платным (серверная проверка), только если в сообщении есть что-то о себе.
 * Никогда не бросает: память - фоновая, ответ человеку от неё не зависит.
 */
export async function rememberFromMessage(
  userId: string,
  message: string,
  source: "chat" | "voice" = "chat",
  deps: MemoryDeps = realDeps,
  accountId?: string | null,
): Promise<{ added: number; removed: number; touched: number } | null> {
  try {
    if (!mayContainSelfFacts(message)) return null;
    if (!(await deps.allowed(userId))) return null;
    const db = await deps.db();
    const normAccount = typeof accountId === "string" && accountId.trim() ? accountId.trim() : null;
    const existing = await loadMemoryFacts(userId, db, normAccount);
    const raw = await deps.callModel({
      instructions: extractionInstructions(existing),
      input: message.slice(0, OKI_MEMORY_INPUT_MAX),
      userId,
    });
    const plan = planMemoryUpdate(existing, parseExtracted(raw, existing.length));
    const now = new Date().toISOString();
    if (plan.remove.length) await db.from("oki_memory").delete().eq("user_id", userId).in("id", plan.remove);
    if (plan.touch.length) await db.from("oki_memory").update({ updated_at: now }).eq("user_id", userId).in("id", plan.touch);
    if (plan.insert.length) {
      const rows = plan.insert.map((f) => ({
        user_id: userId,
        kind: f.kind,
        text: f.text,
        norm: normFact(f.text),
        source,
        updated_at: now,
        ...(normAccount ? { account_id: normAccount } : {}),
      }));
      let res = (await db.from("oki_memory").upsert(rows, { onConflict: "user_id,norm" })) as Q;
      if (res.error && normAccount) {
        const fallbackRows = plan.insert.map((f) => ({
          user_id: userId,
          kind: f.kind,
          text: f.text,
          norm: normFact(f.text),
          source,
          updated_at: now,
        }));
        res = (await db.from("oki_memory").upsert(fallbackRows, { onConflict: "user_id,norm" })) as Q;
      }
      if (res.error) console.error("oki memory save failed", res.error.message ?? "error");
    }
    if (plan.insert.length || plan.remove.length) forgetMemoryCache(userId);
    return { added: plan.insert.length, removed: plan.remove.length, touched: plan.touch.length };
  } catch (e) {
    console.error("oki memory extract failed", e instanceof Error ? e.message.slice(0, 120) : "error");
    return null;
  }
}

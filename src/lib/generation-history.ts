/**
 * «История генераций» (T-729): собирает понятный список операций из журнала кредитов (credit_ledger)
 * и записей генераций (generated_content). Чистые функции без сети - удобно тестировать.
 *
 * Правила:
 * - списание, которое потом вернули целиком (возврат при сбое старта, сохранения или самой генерации),
 *   показывается одной строкой «Не удалось (не списано)» с «-» в кредитах, а сам возврат отдельно не показывается;
 * - частичный возврат показывается отдельной строкой «Возврат кредитов»;
 * - неудавшиеся записи generated_content без пары в журнале добавляются отдельной строкой;
 * - никаких исключений по роли: список строится только по строкам самого пользователя.
 */

export type LedgerInput = {
  id: number | string;
  delta: number;
  reason: string;
  created_at: string;
};
export type GenerationInput = {
  id: string;
  kind: string;
  model: string;
  status: string;
  created_at: string;
  params?: Record<string, unknown> | null;
  error?: string | null;
};

export type HistoryOp =
  | "video"
  | "image"
  | "carousel"
  | "avatar"
  | "storyboard"
  | "oki"
  | "guide"
  | "hooks"
  | "yapping"
  | "grant"
  | "topup"
  | "refund"
  | "other";

export type HistoryStatus = "done" | "processing" | "failed" | "refund" | "credited";

export type HistoryFailReason = "timeout" | "error";

export type HistoryItem = {
  id: string;
  at: string;
  op: HistoryOp;
  /** Модель генерации (внутренний id), если есть. */
  model: string | null;
  /** Сколько штук в одной операции (картинки). */
  count: number;
  status: HistoryStatus;
  /** Списано (отрицательное) или начислено (положительное). null - не списано, показываем «-». */
  credits: number | null;
  /** Причина сбоя (например, timeout), если известна. */
  failReason?: HistoryFailReason | null;
  /** Сколько кредитов вернули за неудавшуюся операцию (при полном возврате). */
  refundedCredits?: number | null;
};

function isTimeoutError(err: string | null | undefined): boolean {
  return Boolean(err && /timeout/i.test(err));
}

export type MonthSummary = {
  operations: number;
  failed: number;
  spent: number;
  byOp: { op: HistoryOp; spent: number; count: number }[];
};

const MODEL_NAMES: Record<string, string> = {
  "gpt-image-2": "GPT Image 2",
  "nano-banana-2-lite": "Nano Banana 2 Lite",
  "nano-banana-2": "Nano Banana 2",
  "nano-banana-pro": "Nano Banana Pro",
  "muse-image-2": "Muse Image 2.0",
  "muse-video-2": "Muse Video 2.0",
  happywan: "Happy One",
  "happywan-prime": "Happy One Prime",
  "seedance-2-mini": "Seedance 2.0 Mini",
  "seedance-2-fast": "Seedance 2.0 Fast",
  "seedance-2-pro": "Seedance 2.0 Pro",
  "seedance-2-5": "Seedance 2.5",
  "seedance-2-6": "Seedance 2.6",
  "google-omni-flash": "Google Omni Flash",
  "kling-avatar": "Kling Avatar",
};

const IMAGE_MODELS = new Set([
  "gpt-image-2",
  "nano-banana-2-lite",
  "nano-banana-2",
  "nano-banana-pro",
  "muse-image-2",
]);

export function historyModelName(model: string | null): string | null {
  if (!model) return null;
  return MODEL_NAMES[model] ?? null;
}

function contentOp(model: string, kind?: string): HistoryOp {
  if (kind === "carousel" || model.startsWith("carousel")) return "carousel";
  if (kind === "image" || IMAGE_MODELS.has(model)) return "image";
  if (kind === "avatar" || model.endsWith("-avatar")) return "avatar";
  if (model === "video-stitch") return "video";
  if (model === "yapping-recording") return "video";
  return "video";
}

type Debit = {
  row: LedgerInput;
  op: HistoryOp;
  model: string | null;
  count: number;
  refunded: number;
  fullRefund: boolean;
  gens: GenerationInput[];
  refundRows: LedgerInput[];
};

const ts = (s: string) => new Date(s).getTime();

function classifyDebit(reason: string): { op: HistoryOp; model: string | null; count: number } {
  if (reason.startsWith("content:")) {
    const [, model = "", n = "1"] = reason.split(":");
    return { op: contentOp(model), model, count: Math.max(1, Number(n) || 1) };
  }
  if (reason === "carousel" || reason.startsWith("carousel"))
    return { op: "carousel", model: null, count: 1 };
  if (reason.startsWith("storyboard")) return { op: "storyboard", model: null, count: 1 };
  if (reason === "oki_chat" || reason === "oki_voice" || reason.startsWith("oki_chat"))
    return { op: "oki", model: null, count: 1 };
  if (reason.startsWith("oki_guide")) return { op: "guide", model: null, count: 1 };
  if (reason === "mcp_hooks" || reason.startsWith("hooks"))
    return { op: "hooks", model: null, count: 1 };
  if (reason.startsWith("yapping")) return { op: "yapping", model: null, count: 1 };
  if (reason === "story_video") return { op: "video", model: null, count: 1 };
  return { op: "other", model: null, count: 1 };
}

/** Какое списание мог вернуть этот возврат. */
function refundMatcher(reason: string): ((d: Debit) => boolean) | null {
  let m = /^content_(?:start|save)_refund:([^:]+)/.exec(reason);
  if (m) {
    const model = m[1];
    return (d) => d.row.reason.startsWith("content:") && d.model === model;
  }
  if (reason.startsWith("content_refund")) return (d) => d.row.reason.startsWith("content:");
  m = /^storyboard:([a-z_]+?)_?(?:start_|save_)?refund/.exec(reason);
  if (m && reason.startsWith("storyboard")) {
    const part = m[1];
    void part;
    return (d) => d.row.reason.startsWith("storyboard");
  }
  if (reason.startsWith("carousel") && reason.includes("refund")) return (d) => d.op === "carousel";
  if (reason.startsWith("yapping") && reason.includes("refund")) return (d) => d.op === "yapping";
  if (reason === "story_video_refund") return (d) => d.row.reason === "story_video";
  if (reason.includes("refund")) return () => true;
  return null;
}

function positiveOp(reason: string): HistoryOp {
  if (reason.includes("refund")) return "refund";
  if (reason.startsWith("topup") || (reason.includes("topup") && !reason.startsWith("admin")))
    return "topup";
  if (reason.startsWith("admin_grant") || reason.includes("grant") || reason.includes("bonus"))
    return "grant";
  return "grant";
}

function attachGenerations(debits: Debit[], generations: GenerationInput[]): Set<string> {
  const gens = [...generations].sort((a, b) => ts(a.created_at) - ts(b.created_at));
  const usedGen = new Set<string>();
  // Каждая запись генерации достаётся ближайшему предшествующему списанию той же модели.
  for (const g of gens) {
    const t = ts(g.created_at);
    let best: Debit | null = null;
    for (const d of debits) {
      const isContent = d.row.reason.startsWith("content:");
      const isCarousel = d.op === "carousel";
      if (!isContent && !isCarousel) continue;
      if (d.gens.length >= d.count) continue;
      if (isContent ? g.model !== d.model : g.kind !== "carousel") continue;
      const dt = ts(d.row.created_at);
      if (t < dt - 5_000 || t > dt + 180_000) continue;
      if (!best || dt >= ts(best.row.created_at)) best = d;
    }
    if (!best) continue;
    best.gens.push(g);
    usedGen.add(g.id);
    best.op = contentOp(g.model, g.kind);
  }
  return usedGen;
}

/** У списания есть готовый результат. */
function looksSucceeded(d: Debit): boolean {
  return d.gens.some((g) => g.status === "ready");
}

export function buildGenerationHistory(
  ledger: LedgerInput[],
  generations: GenerationInput[],
): HistoryItem[] {
  const rows = [...ledger].sort(
    (a, b) => ts(a.created_at) - ts(b.created_at) || Number(a.id) - Number(b.id),
  );
  const debits: Debit[] = [];
  const positives: { row: LedgerInput; op: HistoryOp }[] = [];
  const refunds: LedgerInput[] = [];

  for (const row of rows) {
    if (row.delta < 0) {
      const c = classifyDebit(row.reason);
      debits.push({ row, ...c, refunded: 0, fullRefund: false, gens: [], refundRows: [] });
      continue;
    }
    if (row.delta === 0) continue;
    if (refundMatcher(row.reason)) refunds.push(row);
    else positives.push({ row, op: positiveOp(row.reason) });
  }

  // Сначала связываем списания с записями генераций, чтобы возврат не попал на удачную генерацию.
  const usedGen = attachGenerations(debits, generations);

  for (const row of refunds) {
    const matcher = refundMatcher(row.reason)!;
    const at = ts(row.created_at);
    const candidates = debits.filter(
      (d) =>
        !d.fullRefund &&
        d.refunded < -d.row.delta &&
        matcher(d) &&
        ts(d.row.created_at) <= at &&
        at - ts(d.row.created_at) < 3 * 86400_000,
    );
    const exactAll = [...candidates]
      .reverse()
      .filter((d) => -d.row.delta - d.refunded === row.delta);
    // Полный возврат: сначала списание без удачного результата, потом ближайшее.
    const exact = exactAll.find((d) => !looksSucceeded(d)) ?? exactAll[0];
    const partialPool = candidates.filter((d) => looksSucceeded(d));
    const target =
      exact ?? partialPool[partialPool.length - 1] ?? candidates[candidates.length - 1];
    if (!target) {
      positives.push({ row, op: "refund" });
      continue;
    }
    target.refunded += row.delta;
    target.refundRows.push(row);
    if (target.refunded >= -target.row.delta) target.fullRefund = true;
  }
  // Частичный возврат - отдельная строка. Если списание потом вернули целиком, отдельных строк возврата нет.
  for (const d of debits) {
    if (d.fullRefund) continue;
    for (const rr of d.refundRows) positives.push({ row: rr, op: "refund" });
  }

  const items: HistoryItem[] = [];
  for (const d of debits) {
    const allFailed = d.gens.length > 0 && d.gens.every((g) => g.status === "failed");
    const pending = d.gens.some((g) => g.status === "queued" || g.status === "processing");
    if (d.fullRefund || allFailed) {
      for (const g of d.gens) usedGen.add(g.id);
      const debitAt = ts(d.row.created_at);
      const inferredTimeout =
        d.gens.some((g) => isTimeoutError(g.error)) ||
        (d.gens.length === 0 &&
          d.refundRows.some(
            (rr) =>
              rr.reason.startsWith("content_refund:") && ts(rr.created_at) - debitAt >= 44 * 60_000,
          ));
      items.push({
        id: "l" + d.row.id,
        at: d.row.created_at,
        op: d.op,
        model: d.model,
        count: d.count,
        status: "failed",
        credits: null,
        failReason: inferredTimeout ? "timeout" : "error",
        refundedCredits: d.refunded > 0 ? d.refunded : null,
      });
      continue;
    }
    items.push({
      id: "l" + d.row.id,
      at: d.row.created_at,
      op: d.op,
      model: d.model,
      count: d.count,
      status: pending ? "processing" : "done",
      credits: d.row.delta,
    });
  }
  for (const p of positives) {
    items.push({
      id: "l" + p.row.id,
      at: p.row.created_at,
      op: p.op,
      model: null,
      count: 1,
      status: p.op === "refund" ? "refund" : "credited",
      credits: p.row.delta,
    });
  }
  // Неудавшиеся генерации, которых нет в журнале (например, без списания).
  for (const g of generations) {
    if (g.status !== "failed" || usedGen.has(g.id)) continue;
    items.push({
      id: "g" + g.id,
      at: g.created_at,
      op: contentOp(g.model, g.kind),
      model: g.model,
      count: 1,
      status: "failed",
      credits: null,
      failReason: isTimeoutError(g.error) ? "timeout" : "error",
      refundedCredits: null,
    });
  }
  return items.sort((a, b) => ts(b.at) - ts(a.at));
}

/** Начало текущего месяца по Москве (UTC+3, без перехода на летнее время). */
export function moscowMonthStart(now: Date = new Date()): Date {
  const msk = new Date(now.getTime() + 3 * 3600_000);
  return new Date(Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), 1) - 3 * 3600_000);
}

export function summarizeMonth(items: HistoryItem[], now: Date = new Date()): MonthSummary {
  const start = moscowMonthStart(now).getTime();
  const inMonth = items.filter((i) => ts(i.at) >= start && ts(i.at) <= now.getTime() + 60_000);
  let spent = 0;
  const map = new Map<HistoryOp, { spent: number; count: number }>();
  for (const i of inMonth) {
    if (i.credits === null) continue;
    if (i.credits < 0) {
      spent += -i.credits;
      const cur = map.get(i.op) ?? { spent: 0, count: 0 };
      cur.spent += -i.credits;
      cur.count += 1;
      map.set(i.op, cur);
    } else if (i.op === "refund") {
      // Частичный возврат уменьшает расход месяца.
      spent -= i.credits;
    }
  }
  return {
    operations: inMonth.length,
    failed: inMonth.filter((i) => i.status === "failed").length,
    spent: Math.max(0, spent),
    byOp: [...map.entries()].map(([op, v]) => ({ op, ...v })).sort((a, b) => b.spent - a.spent),
  };
}

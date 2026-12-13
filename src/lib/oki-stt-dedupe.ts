/**
 * Распознавание речи на сервере с защитой от повторов (1.423).
 * Клиент шлёт одну и ту же запись с одним номером запроса: если первая попытка оборвана по таймауту,
 * повторная не запускает второе распознавание и не списывает лимит второй раз, а подхватывает уже идущую
 * или готовую работу. Здесь нет ни сети, ни базы: зависимости подставляются снаружи (в тестах - подставные).
 */
import { createServerStageTimer } from "./oki-latency";

export type SttOutcome =
  | { ok: true; text: string; timing: Record<string, number> }
  | { ok: false; error: string };

type Entry = { at: number; counted: boolean; inflight: Promise<SttOutcome> | null; done: SttOutcome | null };

export type SttDedupeCtx = { alreadyCounted: boolean; markCounted: () => void };

export const OKI_STT_REQ_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/** Номер запроса от клиента: только короткие безопасные символы, иначе считаем, что номера нет. */
export function parseSttRequestId(raw: unknown): string | undefined {
  return typeof raw === "string" && OKI_STT_REQ_ID_RE.test(raw) ? raw : undefined;
}

export function createSttDedupe(opts: { ttlMs?: number; max?: number; now?: () => number } = {}) {
  const ttlMs = opts.ttlMs ?? 120_000;
  const max = opts.max ?? 300;
  const now = opts.now ?? Date.now;
  const map = new Map<string, Entry>();

  function prune() {
    const t = now();
    for (const [k, e] of map) {
      if (!e.inflight && t - e.at > ttlMs) map.delete(k);
    }
    while (map.size > max) {
      const first = map.keys().next().value;
      if (first === undefined) break;
      map.delete(first);
    }
  }

  return {
    size: () => map.size,
    /** Один и тот же ключ: готовый ответ или идущая работа возвращаются как есть, иначе запускается exec. */
    async run(
      key: string,
      exec: (ctx: SttDedupeCtx) => Promise<SttOutcome>,
      onReuse?: (kind: "inflight" | "done") => void,
    ): Promise<SttOutcome> {
      prune();
      let entry = map.get(key);
      if (entry?.done) {
        onReuse?.("done");
        return entry.done;
      }
      if (entry?.inflight) {
        onReuse?.("inflight");
        return entry.inflight;
      }
      if (!entry) {
        entry = { at: now(), counted: false, inflight: null, done: null };
        map.set(key, entry);
      }
      const e = entry;
      e.inflight = exec({ alreadyCounted: e.counted, markCounted: () => (e.counted = true) }).then(
        (r) => {
          e.inflight = null;
          e.at = now();
          // Успех запоминаем. Сбой - нет: повтор может его вылечить, но лимит повторно уже не списывается (counted).
          if (r.ok) e.done = r;
          return r;
        },
        (err) => {
          e.inflight = null;
          throw err;
        },
      );
      return e.inflight;
    },
  };
}

export type SttRunnerDeps = {
  available: () => Promise<boolean>;
  consume: (userId: string) => Promise<{ ok: true } | { ok: false; reason: "limit" }>;
  transcribe: (bytes: Uint8Array, mime: string) => Promise<{ ok: true; text: string } | { ok: false; error: string }>;
  log?: (event: Record<string, unknown>) => void;
  dedupe?: ReturnType<typeof createSttDedupe>;
};

/** Одна «реплика» распознавания: проверка доступности, лимит, само распознавание. С номером запроса - без дублей. */
export function createSttRunner(deps: SttRunnerDeps) {
  const dedupe = deps.dedupe ?? createSttDedupe();
  return {
    async run(userId: string, reqId: string | undefined, bytes: Uint8Array, mime: string): Promise<SttOutcome> {
      const exec = async (ctx: SttDedupeCtx): Promise<SttOutcome> => {
        const timer = createServerStageTimer();
        if (!(await deps.available())) return { ok: false, error: "unavailable" };
        if (!ctx.alreadyCounted) {
          const quota = await deps.consume(userId);
          timer.mark("quota");
          if (!quota.ok) return { ok: false, error: "limit" };
          ctx.markCounted();
        }
        const sttAt = Date.now();
        const res = await deps.transcribe(bytes, mime);
        timer.span("stt", sttAt);
        if (!res.ok) return { ok: false, error: res.error };
        return { ok: true, text: res.text, timing: { ...timer.stages, kb: Math.round(bytes.byteLength / 1024) } };
      };
      if (!reqId) return exec({ alreadyCounted: false, markCounted: () => {} });
      return dedupe.run(`${userId}:${reqId}`, exec, (kind) => deps.log?.({ stage: "stt-dedupe", reuse: kind }));
    },
  };
}

/**
 * Сбор расхода токенов в пределах одного запроса (1.482): ответ OKI в чате или генерация хуков через MCP.
 * Обёртка ИИ (ai-client.server.ts, ai-model-call.server.ts) после каждого вызова модели зовёт recordAiUsage -
 * если вокруг идёт collectAiUsage, вызов попадает в его список. Вне сбора ничего не происходит.
 * Вызовы, которые закончились уже после сбора (фоновая память), уходят в late-обработчик (журнал без списания).
 */
import type { AsyncLocalStorage } from "node:async_hooks";

export type AiUsageCall = {
  /** Метка вызова из обёртки: chat-help, chat-plan, voice, chat-greeting, oki-memory, gw:... */
  kind: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  ok: boolean;
};

type Collector = { calls: AiUsageCall[]; closed: boolean; late: ((call: AiUsageCall) => void) | null };

/**
 * Хранилище создаётся лениво (динамический импорт): модуль попадает и в граф браузерной сборки
 * через обёртку ИИ, а node:async_hooks в браузере нет - статический импорт ронял страницу.
 */
let store: AsyncLocalStorage<Collector> | null = null;

async function ensureStore(): Promise<AsyncLocalStorage<Collector>> {
  if (!store) {
    const { AsyncLocalStorage: Als } = await import("node:async_hooks");
    store ??= new Als<Collector>();
  }
  return store;
}

export type UsageScope = {
  /** Вызовы, которые придут после конца сбора (фоновые), - сюда. */
  onLate: (fn: (call: AiUsageCall) => void) => void;
};

export function recordAiUsage(call: AiUsageCall): void {
  const c = store?.getStore();
  if (!c) return;
  if (!c.closed) {
    c.calls.push(call);
    return;
  }
  try {
    c.late?.(call);
  } catch {
    /* журнал не должен ронять фоновые задачи */
  }
}

/** Выполнить fn и вернуть все вызовы модели, сделанные внутри (в том же асинхронном контексте). */
export async function collectAiUsage<T>(fn: () => Promise<T>): Promise<{ result: T; calls: AiUsageCall[]; scope: UsageScope }> {
  const c: Collector = { calls: [], closed: false, late: null };
  const scope: UsageScope = { onLate: (late) => (c.late = late) };
  try {
    const als = await ensureStore();
    const result = await als.run(c, fn);
    return { result, calls: [...c.calls], scope };
  } finally {
    c.closed = true;
  }
}

/** Снимок вызовов модели, уже записанных в текущий сбор (для расчёта цены «Консилиума» до списания). */
export function peekAiUsageCalls(): AiUsageCall[] {
  const c = store?.getStore();
  return c && !c.closed ? [...c.calls] : [];
}

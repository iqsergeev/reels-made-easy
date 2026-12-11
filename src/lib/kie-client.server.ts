/**
 * Клиент генерации (1.367) - пока заглушка.
 * TODO: подключить внешний API генерации, когда владелец даст ключ и разрешение:
 *  - ключ только из переменной окружения сервера, в коде и логах его нет;
 *  - создать задачу, опрашивать статус в воркере, сразу забирать файл в своё хранилище
 *    (у сервиса файлы живут 14 дней);
 *  - списания кредитов нет: система баланса - отдельная задача с согласия владельца.
 * Пока флаг выключен, сеть не трогаем и ключ не читаем.
 */
export const CONTENT_GENERATION_LIVE = false;

export type GenerationRequest = {
  model: string;
  prompt: string;
  params: Record<string, unknown>;
};

export type GenerationStart = { ok: true; status: "queued"; stub: true } | { ok: false; error: "disabled" };

export async function startGeneration(_req: GenerationRequest): Promise<GenerationStart> {
  if (!CONTENT_GENERATION_LIVE) return { ok: true, status: "queued", stub: true };
  // TODO: реальный вызов появится вместе с ключом. До этого ветка недостижима.
  return { ok: false, error: "disabled" };
}

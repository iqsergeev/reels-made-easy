/** Максимум, который принимает /fail на сайте (zod: 1–2000 символов после trim). */
export const MAX_FAILURE_LENGTH = 2000;
const TARGET_LENGTH = 1500;

/**
 * Короткий текст ошибки для /fail. У execFile сообщение = вся команда ffmpeg (с длинным
 * filtergraph) + весь stderr: это легко больше 2000 символов, и сайт отвечал 400 Invalid payload,
 * а партия навсегда оставалась в «Монтаже». Берём первую строку и хвост stderr, где сама причина.
 */
export function formatFailure(error) {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const cleaned = raw
    .replace(/https?:\/\/\S+/g, "[url]") // подписанные ссылки не уходят в логи
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, " ");
  const lines = cleaned.split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return "Render failed";
  let head = lines[0];
  if (head.length > 300) head = `${head.slice(0, 300)}…`;
  const tail = [];
  let size = head.length;
  for (let i = lines.length - 1; i > 0; i -= 1) {
    const line = lines[i].length > 400 ? `${lines[i].slice(0, 400)}…` : lines[i];
    if (size + line.length + 3 > TARGET_LENGTH) break;
    tail.unshift(line);
    size += line.length + 3;
  }
  const skipped = lines.length - 1 - tail.length;
  const text = [head, ...(skipped > 0 ? ["…"] : []), ...tail].join(" | ");
  return text.slice(0, MAX_FAILURE_LENGTH);
}

/** Сколько символов причины пропуска одного видео уходит на сайт в /complete. */
export const MAX_SKIP_REASON = 300;

/**
 * Собирает ролики (с опциональным параллелизмом внутри батча) и не роняет всю партию из-за одного битого файла:
 * упавшее видео пропускаем и запоминаем, остальные идут в /complete в исходном порядке.
 * Если не собралось ни одно - бросаем ошибку, и партия уходит в /fail, как раньше.
 * @template T
 * @param {T[]} assets
 * @param {(asset: T, index: number) => Promise<{ sequence: number, object_path: string, hook_text: string }>} renderOne
 * @param {(asset: T, index: number) => number} sequenceOf
 * @param {(message: string) => void} [log]
 * @param {{ concurrency?: number }} [options]
 */
export async function renderEachSkippingBroken(assets, renderOne, sequenceOf, log = console.error, options = {}) {
  const limit = Math.max(1, Math.floor(Number(options?.concurrency ?? 1) || 1));
  const rendered = new Array(assets.length);
  const failed = new Array(assets.length);
  let lastError = null;
  let nextIndex = 0;

  const worker = async () => {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= assets.length) return;
      try {
        rendered[index] = await renderOne(assets[index], index);
      } catch (error) {
        lastError = error;
        const sequence = sequenceOf(assets[index], index);
        const reason = formatFailure(error).slice(0, MAX_SKIP_REASON);
        log(`Reel ${sequence} skipped: ${reason}`);
        failed[index] = { sequence, error: reason };
      }
    }
  };

  const workers = Math.min(limit, assets.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));

  const outputs = rendered.filter(Boolean);
  const skipped = failed.filter(Boolean);
  if (!outputs.length) throw lastError ?? new Error("No reels rendered");
  return { outputs, skipped };
}

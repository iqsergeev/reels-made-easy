/**
 * Адреса воркера для образцов «Сценарных роликов» (1.168), тот же Bearer, что у /claim.
 * /scenario-samples - раз в сутки перечитать таблицу и выдать несобранные ссылки;
 * /scenario-sample-collect - кадр 0,5 c (JPEG в data URL) и подпись одного рилса.
 */
import { z } from "zod";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const MAX_BODY = 3_000_000;

const collectInput = z
  .object({
    code: z.string().regex(/^[A-Za-z0-9_-]{5,40}$/),
    frame: z
      .string()
      .max(2_800_000)
      .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
      .nullable()
      .optional(),
    caption: z.string().max(8000).nullable().optional(),
    error: z.string().max(500).nullable().optional(),
  })
  .strict();

export async function handleScenarioSamplesWorker(
  request: Request,
  action: "next" | "collect",
  token: string | undefined,
): Promise<Response> {
  const { authorizeWorkerToken } = await import("./autopilot-refill.server");
  if (!authorizeWorkerToken(request, token)) return json({ error: "Unauthorized" }, 401);
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const { adminDb, nextScenarioCollectJobs, saveCollectedSample } =
      await import("./scenario-samples.server");
    const db = await adminDb();
    if (action === "next") {
      const { sync, items } = await nextScenarioCollectJobs(db);
      return json({
        items,
        sync: sync
          ? sync.ok
            ? { ok: true, total: sync.total, added: sync.added }
            : { ok: false, error: sync.error }
          : null,
      });
    }
    if (Number(request.headers.get("Content-Length")) > MAX_BODY)
      return json({ error: "Body too large" }, 413);
    const body = await request.text();
    if (body.length > MAX_BODY) return json({ error: "Body too large" }, 413);
    let raw: unknown;
    try {
      raw = JSON.parse(body);
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    const parsed = collectInput.safeParse(raw);
    if (!parsed.success) return json({ error: "Invalid payload" }, 400);
    const res = await saveCollectedSample(db, parsed.data);
    return json(res, res.ok ? 200 : 404);
  } catch (error) {
    console.error(
      "scenario samples worker failed",
      error instanceof Error ? error.message.slice(0, 160) : "unknown",
    );
    return json({ error: "Worker operation failed" }, 500);
  }
}

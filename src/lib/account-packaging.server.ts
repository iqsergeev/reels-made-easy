import { ANALYSIS_FALLBACK_MODEL, ANALYSIS_MODEL } from "./account-analysis";
import {
  PACKAGING_PARTS,
  normalizePackaging,
  packagingInstructions,
  packagingPartComplete,
  type AccountPackaging,
  type PackagingPart,
} from "./account-packaging";

export type PackagingCall = (p: {
  userId: string;
  part: PackagingPart;
  instructions: string;
  input: string;
  schema: Record<string, unknown>;
}) => Promise<Record<string, unknown>>;

const PART_TIMEOUT_MS = 150_000;

export const realPackagingCall: PackagingCall = async ({
  userId,
  part,
  instructions,
  input,
  schema,
}) => {
  const oa = await import("./openai-client.server");
  const ask = (model: string) =>
    oa.openaiResponsesText({
      model,
      instructions,
      input,
      json: { name: "account_packaging_" + part, schema },
      maxOutputTokens: 9_000,
      timeoutMs: PART_TIMEOUT_MS,
      signal: AbortSignal.timeout(PART_TIMEOUT_MS),
      userId,
      kind: "account-packaging",
    });
  let text: string;
  try {
    text = await ask(ANALYSIS_MODEL);
  } catch (e) {
    if (e instanceof oa.OpenAiHttpError && (e.status === 400 || e.status === 404))
      text = await ask(ANALYSIS_FALLBACK_MODEL);
    else {
      const ai = await import("./ai-client.server");
      if (e instanceof ai.OkiNotPaidError || !ai.useXai()) throw e;
      text = await ai.xaiChatText({
        userId,
        kind: "account-packaging",
        messages: [
          { role: "system", content: instructions + "\nСхема JSON: " + JSON.stringify(schema) },
          { role: "user", content: input },
        ],
        maxTokens: 9_000,
        signal: AbortSignal.timeout(PART_TIMEOUT_MS),
      });
    }
  }
  const clean = text.replace(/^\s*```[a-z]*\s*/i, "").replace(/\s*```\s*$/, "");
  const parsed = JSON.parse(clean) as unknown;
  if (!parsed || typeof parsed !== "object") throw new Error("bad packaging json");
  return parsed as Record<string, unknown>;
};

/** Три части параллельно; неполную часть перезапрашиваем один раз. */
export async function generatePackaging(
  call: PackagingCall,
  p: { userId: string; input: string; goal: string; baseline: string[] },
): Promise<AccountPackaging> {
  const input = [
    "ЦЕЛЬ АККАУНТА: " +
      (p.goal || "не указана. Определи вероятную цель по подписям последних роликов."),
    "БАЗА СРАВНЕНИЯ:\n" + (p.baseline.length ? p.baseline.join("\n") : "нет данных"),
    p.input,
  ].join("\n\n");
  const parts: PackagingPart[] = ["strategy", "highlights", "plan"];
  const results = await Promise.all(
    parts.map(async (part) => {
      let best: Record<string, unknown> | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const raw = await call({
            userId: p.userId,
            part,
            instructions: packagingInstructions(part),
            input,
            schema: PACKAGING_PARTS[part].schema,
          });
          best = raw;
          if (packagingPartComplete(part, normalizePackaging(raw, p.goal))) break;
        } catch (e) {
          console.error(
            "[account-packaging] part failed",
            part,
            e instanceof Error ? e.name : "error",
          );
        }
      }
      if (!best) throw new Error("packaging part failed: " + part);
      return best;
    }),
  );
  return normalizePackaging(Object.assign({}, ...results) as Record<string, unknown>, p.goal);
}

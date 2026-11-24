import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NICHES, type NicheId } from "./cabinet-content";

type Input = { images: string[]; lang?: "ru" | "en" };
type Out =
  | { ok: true; scan: { niche: NicheId; product: string; audience: string; tone: "ty" | "vy"; notes: string[] } }
  | { ok: false; message: string };

const MAX_LEN = 14 * 1024 * 1024; // ~10 МБ в base64

export const scanProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: Input): Input => {
    const images = Array.isArray(input?.images) ? input.images : [];
    if (images.length < 1 || images.length > 3) throw new Error("Нужно от одного до трёх скриншотов");
    for (const img of images) {
      if (typeof img !== "string" || !/^data:image\/(png|jpe?g|webp|gif|heic|heif);base64,/i.test(img) || img.length > MAX_LEN)
        throw new Error("Неподходящий файл");
    }
    return { images, lang: input?.lang === "en" ? "en" : "ru" };
  })
  .handler(async ({ data }): Promise<Out> => {
    const { generateResponse, GatewayError } = await import("@lovable.dev/ai-gateway");
    const ids = NICHES.map((n) => n.id);
    const list = NICHES.map((n) => `${n.id} — ${n.label}`).join("\n");
    try {
      const res = await generateResponse({
        model: "openai/gpt-6-astra",
        instructions:
          `Ты разбираешь скриншоты Instagram-профиля (шапка, сетка постов, статистика) и заполняешь бриф для сборки Reels. ${data.lang === "en" ? "Write product, audience and notes in English" : "Пиши по-русски"}, коротко и по делу. Ничего не выдумывай сверх того, что видно.`,
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: `Определи направление автора строго из списка (поле niche - id):\n${list}\nЕсли ничего не подходит, выбери самую близкую. product — что человек продаёт (до 80 символов). audience — кому это нужно (до 80 символов). tone — "vy", если автор обращается к подписчикам на «вы» или это официальный бизнес, иначе "ty". notes — 2–3 коротких наблюдения о профиле по шапке и сетке. Ответь JSON.`,
              },
              ...data.images.map((url) => ({ type: "input_image" as const, image_url: url, detail: "auto" as const })),
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "profile_scan",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              required: ["niche", "product", "audience", "tone", "notes"],
              properties: {
                niche: { type: "string", enum: ids },
                product: { type: "string" },
                audience: { type: "string" },
                tone: { type: "string", enum: ["ty", "vy"] },
                notes: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 3 },
              },
            },
          },
        },
      });
      const r = res as unknown as { output_text?: string; output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }> };
      const text =
        r.output_text ??
        r.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ??
        "";
      const parsed = JSON.parse(text) as { niche: string; product: string; audience: string; tone?: string; notes: string[] };
      if (!ids.includes(parsed.niche as NicheId)) throw new Error("bad niche");
      return {
        ok: true,
        scan: {
          niche: parsed.niche as NicheId,
          product: String(parsed.product).slice(0, 120),
          audience: String(parsed.audience).slice(0, 120),
          tone: parsed.tone === "vy" ? "vy" : "ty",
          notes: (parsed.notes ?? []).slice(0, 3).map(String),
        },
      };
    } catch (e) {
      console.error("profile scan failed", e);
      if (e instanceof GatewayError && e.code === "rate_limited")
        return { ok: false, message: "Сервис сейчас занят, попробуй через минуту" };
      return { ok: false, message: "Не получилось разобрать скриншоты. Попробуй другие или напиши пару слов о себе." };
    }
  });

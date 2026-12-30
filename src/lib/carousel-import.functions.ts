import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  IMPORT_SLIDES_MAX,
  IMPORT_SLIDES_MIN,
  IMPORT_SLIDE_MAX_BYTES,
} from "./carousel-import-view";

/** Ручной импорт готовой карусели из «Моего контента»: 2-20 JPG/PNG в нужном порядке. Кредиты не списываются. */
export const importReadyCarousel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    if (!(input instanceof FormData)) throw new Error("form");
    const files = input.getAll("slides").filter((f): f is File => typeof f !== "string");
    if (files.length < IMPORT_SLIDES_MIN || files.length > IMPORT_SLIDES_MAX)
      throw new Error("slides");
    for (const f of files)
      if (f.size < 16 || f.size > IMPORT_SLIDE_MAX_BYTES) throw new Error("size");
    const title = input.get("title");
    const caption = input.get("caption");
    const key = input.get("idempotencyKey");
    return {
      files,
      title: typeof title === "string" ? title.slice(0, 200) : "",
      caption: typeof caption === "string" ? caption.slice(0, 2200) : "",
      idempotencyKey: typeof key === "string" && key.trim() ? key.trim().slice(0, 120) : undefined,
    };
  })
  .handler(async ({ data, context }) => {
    const slides = await Promise.all(
      data.files.map(async (f) => ({ bytes: new Uint8Array(await f.arrayBuffer()) })),
    );
    const { importCarousel } = await import("./carousel-import.server");
    return importCarousel(context.userId, {
      slides,
      title: data.title,
      caption: data.caption,
      idempotencyKey: data.idempotencyKey,
    });
  });

/** MCP import_carousel: готовые слайды JPG/PNG -> карусель в «Моём контенте» без генерации и без кредитов. */
import { z } from "zod";

const slideArg = z.union([
  z.string().trim().min(1).max(2000),
  z
    .object({
      mediaId: z.string().trim().min(1).max(120).optional(),
      url: z.string().trim().min(1).max(2000).optional(),
      fileBase64: z.string().min(16).max(28_000_000).optional(),
    })
    .strict(),
]);

export const mcpImportCarouselArgs = z
  .object({
    slides: z.array(slideArg).min(2).max(20),
    title: z.string().max(200).optional(),
    caption: z.string().max(2200).optional(),
    idempotencyKey: z.string().trim().min(1).max(120).optional(),
  })
  .strict();
export type McpImportCarouselArgs = z.infer<typeof mcpImportCarouselArgs>;

export function normalizeSlideArg(
  s: z.infer<typeof slideArg>,
): { mediaId: string } | { url: string } | { fileBase64: string } | null {
  if (typeof s === "string") return /^https:\/\//i.test(s) ? { url: s } : { mediaId: s };
  if (s.mediaId) return { mediaId: s.mediaId };
  if (s.url) return { url: s.url };
  if (s.fileBase64) return { fileBase64: s.fileBase64 };
  return null;
}

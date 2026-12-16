import { z } from "zod";

/** Наличие источника означает явный выбор. Без выбора поле отсутствует. */
export const productionMemorySourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("author") }).strict(),
  z
    .object({
      kind: z.literal("instagram"),
      accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/u),
    })
    .strict(),
]);

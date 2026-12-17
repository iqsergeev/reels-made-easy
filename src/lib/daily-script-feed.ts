import { z } from "zod";
import { MAX_DAILY_SCRIPTS, type DailyScript } from "./daily-scripts";
import { dailyScriptSourceMode, selectedDailyTopics } from "./daily-script-topics";

const accountId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/)
  .nullable();
export const readDailyScope = z.object({ accountId }).strict();
const timeZone = z
  .string()
  .min(1)
  .max(64)
  .regex(/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/u)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  });
export const dailyChoice = z
  .object({
    count: z.number().int().min(1).max(MAX_DAILY_SCRIPTS),
    timeZone,
    lang: z.enum(["ru", "en"]),
    topics: selectedDailyTopics.default([]),
    sourceMode: dailyScriptSourceMode.default("memory"),
  })
  .strict();

export const dailyChange = z.discriminatedUnion("enabled", [
  readDailyScope.extend({ enabled: z.literal(false) }),
  readDailyScope.extend({
    ...dailyChoice.shape,
    count: z.number().int().min(1).max(3),
    sourceMode: z.literal("memory").default("memory"),
    enabled: z.literal(true),
  }),
]);
export type DailyChange = z.infer<typeof dailyChange>;
export type DailyPreferences = z.infer<typeof dailyChoice> & { enabled: boolean };
export type DailyFeed = {
  availability: "ready" | "paused" | "needs_profile" | "subscription";
  settings: DailyPreferences | null;
  days: { day: string; scripts: DailyScript[] }[];
};
export type DailyTargets = { id: string; username: string }[];

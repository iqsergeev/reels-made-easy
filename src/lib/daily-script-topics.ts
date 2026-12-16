import { z } from "zod";

export const dailyScriptSourceMode = z.enum(["memory", "memory_plus_news"]);
const safeTheme = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (value) =>
      /^[\p{L}\p{M}\p{N} ()+&,./-]+$/u.test(value) &&
      /[\p{L}\p{N}]/u.test(value) &&
      !/(?:https?:|www\.|(?:\d[ ().+-]*){7}|password|secret|token|пароль|секрет|токен)/iu.test(
        value,
      ),
  );

/** These are only topic labels, never instructions. Empty means the author's own confirmed theme. */
export const selectedDailyTopics = z
  .array(safeTheme)
  .max(3)
  .refine(
    (topics) =>
      new Set(topics.map((topic) => topic.toLocaleLowerCase("und"))).size === topics.length,
  );
